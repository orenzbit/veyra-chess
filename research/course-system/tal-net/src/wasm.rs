//! Browser interface: load the weights, then ask for move probabilities. Plain C ABI, no bindings library.
use crate::{board::*, features, net};
use std::ptr::addr_of_mut;

static mut WEIGHTS: Vec<f32> = Vec::new();
static mut BUF: Vec<u8> = Vec::new();

/// A buffer of `len` bytes for the caller to write into.
#[no_mangle]
pub extern "C" fn alloc(len: usize) -> *mut u8 {
    unsafe { let b = &mut *addr_of_mut!(BUF); b.clear(); b.resize(len, 0); b.as_mut_ptr() }
}
#[no_mangle]
pub extern "C" fn load(len: usize) -> i32 {
    unsafe {
        match net::from_bytes(&(&*addr_of_mut!(BUF))[..len]) { Some(p) => { *addr_of_mut!(WEIGHTS) = p; 1 } None => 0 }
    }
}
/// Input: FEN of `len` bytes in the buffer. Squares are a1=0..h8=63, -1 when unknown.
/// Output: "uci:probability,..." best first; returns its length, at `output()`.
#[no_mangle]
pub extern "C" fn predict(len: usize, last_to: i32, own_last: i32) -> usize {
    unsafe {
        let buf = &mut *addr_of_mut!(BUF);
        let weights = &*addr_of_mut!(WEIGHTS);
        let fen = String::from_utf8_lossy(&buf[..len]).into_owned();
        let out = match Board::from_fen(&fen) {
            Some(b) if !weights.is_empty() => {
                let legal = b.legal();
                if legal.is_empty() { String::new() } else {
                    let sq = |v: i32| if (0..64).contains(&v) { Some(v as u8) } else { None };
                    let (x, moves) = features::extract(&b, sq(last_to), sq(own_last), &legal, false);
                    let pr = net::predict(weights, &x, &moves);
                    let mut order: Vec<usize> = (0..pr.len()).collect();
                    order.sort_by(|&a, &c| pr[c].total_cmp(&pr[a]));
                    order.iter().map(|&i| format!("{}:{:.5}", legal[i].uci(), pr[i])).collect::<Vec<_>>().join(",")
                }
            }
            _ => String::new(),
        };
        buf.clear();
        buf.extend_from_slice(out.as_bytes());
        buf.len()
    }
}
#[no_mangle]
pub extern "C" fn output() -> *const u8 { unsafe { (*addr_of_mut!(BUF)).as_ptr() } }
