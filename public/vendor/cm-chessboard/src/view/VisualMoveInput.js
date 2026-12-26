/**
 * Author and copyright: Stefan Haack (https://shaack.com)
 * Repository: https://github.com/shaack/cm-chessboard
 * License: MIT, see file 'LICENSE'
 */

import {Svg} from "../lib/Svg.js"
import {Utils} from "../lib/Utils.js"

const MOVE_INPUT_STATE = {
    waitForInputStart: "waitForInputStart",
    pieceClickedThreshold: "pieceClickedThreshold",
    clickTo: "clickTo",
    secondClickThreshold: "secondClickThreshold",
    dragTo: "dragTo",
    clickDragTo: "clickDragTo",
    moveDone: "moveDone",
    reset: "reset"
}

export const MOVE_CANCELED_REASON = {
    secondClick: "secondClick", // clicked the same piece
    secondaryClick: "secondaryClick", // right click while moving
    movedOutOfBoard: "movedOutOfBoard",
    draggedBack: "draggedBack", // dragged to the start square
    clickedAnotherPiece: "clickedAnotherPiece", // of the same color
    touchCanceled: "touchCanceled",
    movedPieceChanged: "movedPieceChanged", // the held piece changed on the board, most likely got captured
    canceled: "canceled" // cancelled programmatically via chessboard.cancelMoveInput()
}

const DRAG_THRESHOLD = 4


/**
 * Map a pointer position to a board square from the rendered board rectangle.
 * Hit-testing by coordinates (not by e.target) keeps drag/click reliable when the
 * pointer is over a piece, marker or coordinate label, and when the SVG has been
 * resized: the square is where the pointer visibly is. `borderFraction` is the
 * frame border as a fraction of the board width (0 for borderless boards).
 * Returns null outside the playable area.
 */
export function squareFromPoint(rect, clientX, clientY, orientation, borderFraction = 0) {
    if (!rect || !rect.width || !rect.height) return null
    const borderX = rect.width * borderFraction
    const borderY = rect.height * borderFraction
    const innerWidth = rect.width - 2 * borderX
    const innerHeight = rect.height - 2 * borderY
    if (innerWidth <= 0 || innerHeight <= 0) return null
    const col = Math.floor((clientX - rect.left - borderX) / innerWidth * 8)
    const row = Math.floor((clientY - rect.top - borderY) / innerHeight * 8)
    if (col < 0 || col > 7 || row < 0 || row > 7) return null
    const file = orientation === "b" ? 7 - col : col
    const rank = orientation === "b" ? row + 1 : 8 - row
    return "abcdefgh"[file] + rank
}

export class VisualMoveInput {

    constructor(view) {
        this.view = view
        this.chessboard = view.chessboard
        this.moveInputState = null
        this.fromSquare = null
        this.toSquare = null
        this.movedPiece = null
        this.legalHints = null
        this.hoverSquare = null
        this.grabOffset = {x: 0, y: 0}
        this.lastPointer = null

        this.setMoveInputState(MOVE_INPUT_STATE.waitForInputStart)
    }

    squareAt(clientX, clientY) {
        const rect = this.view.svg.getBoundingClientRect()
        const borderFraction = this.view.width ? (this.view.borderSize || 0) / this.view.width : 0
        return squareFromPoint(rect, clientX, clientY, this.chessboard.state.orientation, borderFraction)
    }

    moveInputStartedCallback(square) {
        const result = this.view.moveInputStartedCallback(square)
        if (result) {
            this.chessboard.state.moveInputProcess = Utils.createTask()
            this.chessboard.state.moveInputProcess.then((result) => {
                if (this.moveInputState === MOVE_INPUT_STATE.waitForInputStart ||
                    this.moveInputState === MOVE_INPUT_STATE.moveDone) {
                    this.view.moveInputFinishedCallback(this.fromSquare, this.toSquare, result)
                }
            })
        }
        return result
    }

    movingOverSquareCallback(fromSquare, toSquare) {
        this.view.movingOverSquareCallback(fromSquare, toSquare)
    }

    validateMoveInputCallback(fromSquare, toSquare) {
        const result = this.view.validateMoveInputCallback(fromSquare, toSquare)
        this.chessboard.state.moveInputProcess.resolve(result)
        return result
    }

    moveInputCanceledCallback(fromSquare, toSquare, reason) {
        this.view.moveInputCanceledCallback(fromSquare, toSquare, reason)
        this.chessboard.state.moveInputProcess.resolve()
    }

    // Legal-move dots/rings, drawn for every board that enables move input.
    // Exact moves come from the board's handler (event.legalMoves in
    // moveInputStarted, captured by the view); the fallback derives them from
    // the board position + piece colour via the rules layer when present.
    fallbackLegalHints(square) {
        try {
            const Chess = globalThis.ChessLib && globalThis.ChessLib.Chess
            const piece = this.chessboard.getPiece(square)
            if (!Chess || !piece) return []
            const fen = `${this.chessboard.getPosition()} ${piece.substring(0, 1)} - - 0 1`
            return new Chess(fen).moves({square, verbose: true}).map(m => ({to: m.to, captured: m.captured}))
        } catch { return [] }
    }

    drawLegalHints(square) {
        this.clearLegalHints()
        const provided = this.view.legalMoveHints
        const raw = Array.isArray(provided) ? provided : this.fallbackLegalHints(square)
        const seen = new Set()
        const hints = []
        for (const m of raw || []) {
            const to = typeof m === "string" ? m : m && m.to
            if (!to || seen.has(to)) continue
            seen.add(to)
            hints.push({to, captured: !!(m && (m.captured || this.chessboard.getPiece(to)))})
        }
        this.legalHints = {from: square, hints}
        this.redrawLegalHints()
    }

    redrawLegalHints() {
        if (!this.legalHints) return
        if (this.hintsGroup) Svg.removeElement(this.hintsGroup)
        const group = Svg.addElement(this.view.interactiveTopLayer, "g", {class: "legal-move-hints", "aria-hidden": "true"})
        this.hintsGroup = group
        const sw = this.view.squareWidth, sh = this.view.squareHeight
        const origin = this.view.squareToPoint(this.legalHints.from)
        Svg.addElement(group, "rect", {class: "legal-origin", x: origin.x, y: origin.y, width: sw, height: sh})
        if (this.hoverSquare && this.hoverSquare !== this.legalHints.from &&
            this.legalHints.hints.some(h => h.to === this.hoverSquare)) {
            const hp = this.view.squareToPoint(this.hoverSquare)
            Svg.addElement(group, "rect", {class: "legal-hover", x: hp.x, y: hp.y, width: sw, height: sh})
        }
        for (const hint of this.legalHints.hints) {
            const pt = this.view.squareToPoint(hint.to)
            const cx = pt.x + sw / 2, cy = pt.y + sh / 2
            if (hint.captured) {
                Svg.addElement(group, "circle", {class: "legal-ring", cx, cy, r: sw * 0.46,
                    "stroke-width": Math.max(2, sw * 0.07)})
            } else {
                Svg.addElement(group, "circle", {class: "legal-dot", cx, cy, r: sw * 0.14})
            }
        }
    }

    setHoverSquare(square) {
        if (square === this.hoverSquare) return
        this.hoverSquare = square
        if (this.legalHints) this.redrawLegalHints()
    }

    clearLegalHints() {
        this.legalHints = null
        this.hoverSquare = null
        if (this.hintsGroup) { Svg.removeElement(this.hintsGroup); this.hintsGroup = null }
    }

    squareCenterClient(square) {
        const rect = this.view.svg.getBoundingClientRect()
        const pt = this.view.squareToPoint(square)
        const scaleX = rect.width / this.view.width, scaleY = rect.height / this.view.height
        return {x: rect.left + (pt.x + this.view.squareWidth / 2) * scaleX,
                y: rect.top + (pt.y + this.view.squareHeight / 2) * scaleY}
    }

    setMoveInputState(newState, params = undefined) {
        const prevState = this.moveInputState
        this.moveInputState = newState

        switch (newState) {

            case MOVE_INPUT_STATE.waitForInputStart:
                break

            case MOVE_INPUT_STATE.pieceClickedThreshold:
                if (MOVE_INPUT_STATE.waitForInputStart !== prevState && MOVE_INPUT_STATE.clickTo !== prevState) {
                    throw new Error("moveInputState")
                }
                if (this.pointerMoveListener) {
                    removeEventListener(this.pointerMoveListener.type, this.pointerMoveListener)
                    this.pointerMoveListener = null
                }
                if (this.pointerUpListener) {
                    removeEventListener(this.pointerUpListener.type, this.pointerUpListener)
                    this.pointerUpListener = null
                }
                if (this.pointerCancelListener) {
                    removeEventListener(this.pointerCancelListener.type, this.pointerCancelListener)
                    this.pointerCancelListener = null
                }
                this.fromSquare = params.square
                this.toSquare = null
                this.movedPiece = params.piece
                this.startPoint = params.point
                this.lastPointer = params.point
                // Preserve where inside the square the piece was grabbed, so the
                // drag ghost starts exactly over the piece: zero jump at drag start.
                const center = this.squareCenterClient(params.square)
                this.grabOffset = {x: params.point.x - center.x, y: params.point.y - center.y}
                this.drawLegalHints(params.square)
                if (!this.pointerMoveListener && !this.pointerUpListener) {
                    if (params.type === "mousedown") {
                        this.pointerMoveListener = this.onPointerMove.bind(this)
                        this.pointerMoveListener.type = "mousemove"
                        addEventListener("mousemove", this.pointerMoveListener)
                        this.pointerUpListener = this.onPointerUp.bind(this)
                        this.pointerUpListener.type = "mouseup"
                        addEventListener("mouseup", this.pointerUpListener)
                    } else if (params.type === "touchstart") {
                        this.pointerMoveListener = this.onPointerMove.bind(this)
                        this.pointerMoveListener.type = "touchmove"
                        addEventListener("touchmove", this.pointerMoveListener, {passive: false})
                        this.pointerUpListener = this.onPointerUp.bind(this)
                        this.pointerUpListener.type = "touchend"
                        addEventListener("touchend", this.pointerUpListener)
                        this.pointerCancelListener = this.onPointerCancel.bind(this)
                        this.pointerCancelListener.type = "touchcancel"
                        addEventListener("touchcancel", this.pointerCancelListener)
                    } else {
                        throw Error("4b74af")
                    }
                    if (!this.contextMenuListener) {
                        this.contextMenuListener = this.onContextMenu.bind(this)
                        this.chessboard.view.svg.addEventListener("contextmenu", this.contextMenuListener)
                    }
                } else {
                    throw Error("94ad0c")
                }
                break

            case MOVE_INPUT_STATE.clickTo:
                if (this.draggablePiece) {
                    Svg.removeElement(this.draggablePiece)
                    this.draggablePiece = null
                }
                if (prevState === MOVE_INPUT_STATE.dragTo) {
                    this.view.setPieceVisibility(params.square, true)
                }
                break

            case MOVE_INPUT_STATE.secondClickThreshold:
                if (MOVE_INPUT_STATE.clickTo !== prevState) {
                    throw new Error("moveInputState")
                }
                this.startPoint = params.point
                break

            case MOVE_INPUT_STATE.dragTo:
                if (MOVE_INPUT_STATE.pieceClickedThreshold !== prevState) {
                    throw new Error("moveInputState")
                }
                if (this.view.chessboard.state.inputEnabled()) {
                    this.view.setPieceVisibility(params.square, false)
                    this.createDraggablePiece(params.piece)
                }
                break

            case MOVE_INPUT_STATE.clickDragTo:
                if (MOVE_INPUT_STATE.secondClickThreshold !== prevState) {
                    throw new Error("moveInputState")
                }
                if (this.view.chessboard.state.inputEnabled()) {
                    this.view.setPieceVisibility(params.square, false)
                    this.createDraggablePiece(params.piece)
                }
                break

            case MOVE_INPUT_STATE.moveDone:
                if ([MOVE_INPUT_STATE.dragTo, MOVE_INPUT_STATE.clickTo, MOVE_INPUT_STATE.clickDragTo].indexOf(prevState) === -1) {
                    throw new Error("moveInputState")
                }
                this.toSquare = params.square
                this.clearLegalHints()
                // if the move was already validated, don't trigger the validator again so possible user side effects run once at most
                const validated = params.validated !== undefined ? 
                    params.validated : this.validateMoveInputCallback(this.fromSquare, this.toSquare)
                if (this.toSquare && validated) {
                    // A click move always completes with its own animation, unless the
                    // validator opted out via `event.animate = false` (see ChessboardView).
                    const animate = prevState === MOVE_INPUT_STATE.clickTo && this.chessboard.state.moveInputAnimate !== false
                    const settle = this.draggablePiece ? this.animateGhostTo(this.squareCenterClient(this.toSquare), 90) : Promise.resolve()
                    Promise.all([this.chessboard.movePiece(this.fromSquare, this.toSquare, animate), settle]).then(() => {
                        if (prevState === MOVE_INPUT_STATE.clickTo) {
                            this.view.setPieceVisibility(this.toSquare, true)
                        }
                        this.setMoveInputState(MOVE_INPUT_STATE.reset)
                    })
                } else if (this.draggablePiece) {
                    // Illegal drop: glide back to the origin square, then restore.
                    const from = this.fromSquare
                    this.animateGhostTo(this.squareCenterClient(from), 170).then(() => {
                        this.view.setPieceVisibility(from, true)
                        this.setMoveInputState(MOVE_INPUT_STATE.reset)
                    })
                } else {
                    this.view.setPieceVisibility(this.fromSquare, true)
                    this.setMoveInputState(MOVE_INPUT_STATE.reset)
                }
                break

            case MOVE_INPUT_STATE.reset:
                this.clearLegalHints()
                if (this.fromSquare && !this.toSquare && this.movedPiece) {
                    this.chessboard.state.position.setPiece(this.fromSquare, this.movedPiece)
                }
                this.fromSquare = null
                this.toSquare = null
                this.movedPiece = null
                if (this.draggablePiece) {
                    Svg.removeElement(this.draggablePiece)
                    this.draggablePiece = null
                }
                if (this.pointerMoveListener) {
                    removeEventListener(this.pointerMoveListener.type, this.pointerMoveListener)
                    this.pointerMoveListener = null
                }
                if (this.pointerUpListener) {
                    removeEventListener(this.pointerUpListener.type, this.pointerUpListener)
                    this.pointerUpListener = null
                }
                if (this.pointerCancelListener) {
                    removeEventListener(this.pointerCancelListener.type, this.pointerCancelListener)
                    this.pointerCancelListener = null
                }
                if (this.contextMenuListener) {
                    this.chessboard.view.svg.removeEventListener("contextmenu", this.contextMenuListener)
                    this.contextMenuListener = null
                }
                this.setMoveInputState(MOVE_INPUT_STATE.waitForInputStart)
                // set temporarily hidden pieces visible again
                const hiddenPieces = this.view.piecesGroup.querySelectorAll("[visibility=hidden]")
                for (let i = 0; i < hiddenPieces.length; i++) {
                    hiddenPieces[i].removeAttribute("visibility")
                }
                break

            default:
                throw Error(`260b09: moveInputState ${newState}`)
        }
    }

    createDraggablePiece(pieceName) {
        // maybe I should use the existing piece from the board and don't create a new one
        if (this.draggablePiece) {
            throw Error("draggablePiece already exists")
        }
        this.draggablePiece = Svg.createSvg(document.body)
        this.draggablePiece.classList.add("cm-chessboard-draggable-piece")
        this.draggablePiece.setAttribute("width", this.view.squareWidth)
        this.draggablePiece.setAttribute("height", this.view.squareHeight)
        this.draggablePiece.setAttribute("style", "pointer-events: none; position: fixed; left: 0; top: 0; will-change: transform; transform-origin: center; z-index: 9999; filter: drop-shadow(0 6px 8px rgba(0,0,0,.45))")
        this.draggablePiece.name = pieceName
        const spriteUrl = this.chessboard.props.assetsCache ? "" : this.view.getSpriteUrl()
        const piece = Svg.addElement(this.draggablePiece, "use", {
            href: `${spriteUrl}#${pieceName}`
        })
        const scaling = this.view.squareHeight / this.chessboard.props.style.pieces.tileSize
        const transformScale = (this.draggablePiece.createSVGTransform())
        transformScale.setScale(scaling, scaling)
        piece.transform.baseVal.appendItem(transformScale)
        // Start exactly where the piece sits (grab offset preserved), never at 0,0.
        if (this.lastPointer) this.placeGhost(this.lastPointer.x, this.lastPointer.y, false)
    }

    placeGhost(x, y, lifted = true) {
        if (!this.draggablePiece) return
        const half = this.view.squareHeight / 2
        const cx = x - this.grabOffset.x, cy = y - this.grabOffset.y
        this.ghostCenter = {x: cx, y: cy}
        this.draggablePiece.style.transform =
            `translate3d(${cx - half}px, ${cy - half}px, 0) scale(${lifted ? 1.08 : 1})`
    }

    // Smooth glide of the ghost to a square centre (drop settle / snap-back).
    animateGhostTo(center, duration) {
        if (!this.draggablePiece || !this.ghostCenter) return Promise.resolve()
        const ghost = this.draggablePiece
        const from = {...this.ghostCenter}
        const half = this.view.squareHeight / 2
        return new Promise(resolve => {
            const t0 = performance.now()
            const step = (now) => {
                if (this.draggablePiece !== ghost) { resolve(); return }
                const k = Math.min(1, (now - t0) / duration)
                const e = 1 - Math.pow(1 - k, 3) // ease-out cubic
                const cx = from.x + (center.x - from.x) * e
                const cy = from.y + (center.y - from.y) * e
                this.ghostCenter = {x: cx, y: cy}
                ghost.style.transform = `translate3d(${cx - half}px, ${cy - half}px, 0) scale(${1.08 - 0.08 * e})`
                if (k < 1) requestAnimationFrame(step); else resolve()
            }
            requestAnimationFrame(step)
        })
    }

    moveDraggablePiece(x, y) {
        // transform-only ghost movement (no layout), coalesced to one paint per frame
        this.dragPoint = {x, y}
        if (this.dragRaf) return
        this.dragRaf = requestAnimationFrame(() => {
            this.dragRaf = null
            if (!this.draggablePiece || !this.dragPoint) return
            this.placeGhost(this.dragPoint.x, this.dragPoint.y, true)
        })
    }

    onPointerDown(e) {
        if (!(e.type === "mousedown" && e.button === 0 || e.type === "touchstart")) {
            return
        }
        const downPoint = e.type === "mousedown" ? {x: e.clientX, y: e.clientY} : {x: e.touches[0].clientX, y: e.touches[0].clientY}
        const square = this.squareAt(downPoint.x, downPoint.y)
        if (!square) { // pointer outside the playable board area
            return
        }
        const pieceName = this.chessboard.getPiece(square)
        let color
        if (pieceName) {
            color = pieceName ? pieceName.substring(0, 1) : null
            // allow scrolling, if not pointed on draggable piece
            if (color === "w" && this.chessboard.state.inputWhiteEnabled ||
                color === "b" && this.chessboard.state.inputBlackEnabled) {
                e.preventDefault()
            }
        }
        if (this.moveInputState !== MOVE_INPUT_STATE.waitForInputStart ||
            this.chessboard.state.inputWhiteEnabled && color === "w" ||
            this.chessboard.state.inputBlackEnabled && color === "b") {
            let point
            if (e.type === "mousedown") {
                point = {x: e.clientX, y: e.clientY}
            } else if (e.type === "touchstart") {
                point = {x: e.touches[0].clientX, y: e.touches[0].clientY}
            }
            if (this.moveInputState === MOVE_INPUT_STATE.waitForInputStart && pieceName && this.moveInputStartedCallback(square)) {
                this.setMoveInputState(MOVE_INPUT_STATE.pieceClickedThreshold, {
                    square: square,
                    piece: pieceName,
                    point: point,
                    type: e.type
                })
            } else if (this.moveInputState === MOVE_INPUT_STATE.clickTo) {
                if (square === this.fromSquare) {
                    this.setMoveInputState(MOVE_INPUT_STATE.secondClickThreshold, {
                        square: square,
                        piece: pieceName,
                        point: point,
                        type: e.type
                    })
                } else {
                    const pieceName = this.chessboard.getPiece(square)
                    const pieceColor = pieceName ? pieceName.substring(0, 1) : null
                    const startPieceName = this.chessboard.getPiece(this.fromSquare)
                    const startPieceColor = startPieceName ? startPieceName.substring(0, 1) : null
                    if (color && startPieceColor === pieceColor) {
                        // added to allow moves into own pieces, useful for chess960 castle style or recapture premoves
                        // result holds false if the user legality checker deemed the move into another own piece as illegal
                        // in that case, we start a new move by selecting the target piece
                        const result = this.validateMoveInputCallback(this.fromSquare, square)
                        if (!result) {
                            this.moveInputCanceledCallback(this.fromSquare, square, MOVE_CANCELED_REASON.clickedAnotherPiece)
                            if (this.moveInputStartedCallback(square)) {
                                this.setMoveInputState(MOVE_INPUT_STATE.pieceClickedThreshold, {
                                    square: square,
                                    piece: pieceName,
                                    point: point,
                                    type: e.type
                                })
                            } else {
                                this.setMoveInputState(MOVE_INPUT_STATE.reset)
                            }
                        } else {
                            // if the user deemed the move into own piece legal, execute it
                            // but prevent validating the move again with the validated flag
                            this.setMoveInputState(MOVE_INPUT_STATE.moveDone, {square: square, validated: true})
                        }
                    } else {
                        this.setMoveInputState(MOVE_INPUT_STATE.moveDone, {square: square})
                    }
                }
            }
        }
    }

    onPointerMove(e) {
        if (e.type === "touchmove" && this.isDragging()) e.preventDefault()
        let pageX, pageY, clientX, clientY
        if (e.type === "mousemove") {
            clientX = e.clientX
            clientY = e.clientY
            pageX = e.pageX
            pageY = e.pageY
        } else if (e.type === "touchmove") {
            clientX = e.touches[0].clientX
            clientY = e.touches[0].clientY
            pageX = e.touches[0].pageX
            pageY = e.touches[0].pageY
        }
        this.lastPointer = {x: clientX, y: clientY}
        if (this.moveInputState === MOVE_INPUT_STATE.pieceClickedThreshold || this.moveInputState === MOVE_INPUT_STATE.secondClickThreshold) {
            if (Math.abs(this.startPoint.x - clientX) > DRAG_THRESHOLD || Math.abs(this.startPoint.y - clientY) > DRAG_THRESHOLD) {
                if (this.moveInputState === MOVE_INPUT_STATE.secondClickThreshold) {
                    this.setMoveInputState(MOVE_INPUT_STATE.clickDragTo, {
                        square: this.fromSquare,
                        piece: this.movedPiece
                    })
                } else {
                    this.setMoveInputState(MOVE_INPUT_STATE.dragTo, {square: this.fromSquare, piece: this.movedPiece})
                }
                if (this.view.chessboard.state.inputEnabled()) {
                    this.moveDraggablePiece(clientX, clientY)
                }
            }
        } else if (this.moveInputState === MOVE_INPUT_STATE.dragTo || this.moveInputState === MOVE_INPUT_STATE.clickDragTo || this.moveInputState === MOVE_INPUT_STATE.clickTo) {
            const square = this.squareAt(clientX, clientY)
            this.setHoverSquare(square)
            if (square) {
                if (square !== this.fromSquare && square !== this.toSquare) {
                    this.toSquare = square
                    this.movingOverSquareCallback(this.fromSquare, this.toSquare)
                } else if (square === this.fromSquare && this.toSquare !== null) {
                    this.toSquare = null
                    this.movingOverSquareCallback(this.fromSquare, null)
                }
            } else if (this.toSquare !== null) {
                this.toSquare = null
                this.movingOverSquareCallback(this.fromSquare, null)
            }

            if (this.view.chessboard.state.inputEnabled() && (this.moveInputState === MOVE_INPUT_STATE.dragTo || this.moveInputState === MOVE_INPUT_STATE.clickDragTo)) {
                this.moveDraggablePiece(clientX, clientY)
            }
        }
    }

    onPointerUp(e) {
        const upPoint = e.type === "mouseup"
            ? {x: e.clientX, y: e.clientY}
            : {x: e.changedTouches[0].clientX, y: e.changedTouches[0].clientY}
        const square = this.squareAt(upPoint.x, upPoint.y)
        {
            if (square) {
                if (this.moveInputState === MOVE_INPUT_STATE.dragTo || this.moveInputState === MOVE_INPUT_STATE.clickDragTo) {
                    if (this.fromSquare === square) {
                        this.chessboard.state.position.setPiece(this.fromSquare, this.movedPiece)
                        const from = this.fromSquare
                        this.moveInputCanceledCallback(square, null, MOVE_CANCELED_REASON.draggedBack)
                        this.animateGhostTo(this.squareCenterClient(from), 150).then(() => {
                            this.view.setPieceVisibility(from)
                            this.setMoveInputState(MOVE_INPUT_STATE.reset)
                        })
                    } else {
                        this.setMoveInputState(MOVE_INPUT_STATE.moveDone, {square: square})
                    }
                } else if (this.moveInputState === MOVE_INPUT_STATE.pieceClickedThreshold) {
                    this.setMoveInputState(MOVE_INPUT_STATE.clickTo, {square: square})
                } else if (this.moveInputState === MOVE_INPUT_STATE.secondClickThreshold) {
                    this.setMoveInputState(MOVE_INPUT_STATE.reset)
                    this.moveInputCanceledCallback(square, null, MOVE_CANCELED_REASON.secondClick)
                }
            } else {
                // Dropped outside the board: an input miss, never a judged move.
                const moveStartSquare = this.fromSquare
                this.moveInputCanceledCallback(moveStartSquare, null, MOVE_CANCELED_REASON.movedOutOfBoard)
                if (this.draggablePiece && moveStartSquare) {
                    this.animateGhostTo(this.squareCenterClient(moveStartSquare), 170).then(() => {
                        this.view.redrawPieces()
                        this.setMoveInputState(MOVE_INPUT_STATE.reset)
                    })
                } else {
                    this.view.redrawPieces()
                    this.setMoveInputState(MOVE_INPUT_STATE.reset)
                }
            }
        }
    }

    onPointerCancel() {
        this.view.redrawPieces()
        const moveStartSquare = this.fromSquare
        this.setMoveInputState(MOVE_INPUT_STATE.reset)
        this.moveInputCanceledCallback(moveStartSquare, null, MOVE_CANCELED_REASON.touchCanceled)
    }

    onContextMenu(e) { // while moving
        e.preventDefault()
        this.view.redrawPieces()
        this.setMoveInputState(MOVE_INPUT_STATE.reset)
        this.moveInputCanceledCallback(this.fromSquare, null, MOVE_CANCELED_REASON.secondaryClick)
    }

    // Cancel a move input that is currently in progress. No-op when idle.
    cancelMoveInput() {
        if (this.moveInputState !== MOVE_INPUT_STATE.waitForInputStart) {
            const moveStartSquare = this.fromSquare
            this.view.redrawPieces()
            this.setMoveInputState(MOVE_INPUT_STATE.reset)
            this.moveInputCanceledCallback(moveStartSquare, null, MOVE_CANCELED_REASON.canceled)
        }
    }

    // Called after the board position changed (setPosition/movePiece/setPiece).
    // If the piece we are holding changed on its square — most likely captured
    // by an external position update — cancel the in-progress move input.
    positionChanged() {
        // Only cancel while actually holding a piece. Never in moveDone/reset:
        // completing a move itself goes through movePiece() and must not self-cancel.
        const holdingStates = [
            MOVE_INPUT_STATE.pieceClickedThreshold,
            MOVE_INPUT_STATE.clickTo,
            MOVE_INPUT_STATE.secondClickThreshold,
            MOVE_INPUT_STATE.dragTo,
            MOVE_INPUT_STATE.clickDragTo
        ]
        if (this.fromSquare && holdingStates.includes(this.moveInputState) &&
            this.chessboard.getPiece(this.fromSquare) !== this.movedPiece) {
            const moveStartSquare = this.fromSquare
            // drop the stale held piece so the reset branch does not stamp it
            // back onto the square, overwriting the piece just placed there
            this.movedPiece = null
            this.setMoveInputState(MOVE_INPUT_STATE.reset)
            this.moveInputCanceledCallback(moveStartSquare, null, MOVE_CANCELED_REASON.movedPieceChanged)
        }
    }

    isDragging() {
        return this.moveInputState === MOVE_INPUT_STATE.dragTo || this.moveInputState === MOVE_INPUT_STATE.clickDragTo
    }

    destroy() {
        this.setMoveInputState(MOVE_INPUT_STATE.reset)
    }

}
