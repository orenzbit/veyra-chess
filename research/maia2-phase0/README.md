# Maia-2 Phase 0: isolated feasibility experiment

Status: BLOCKED before inference; not an integration or production dependency. Do not add this experiment's dependencies or weights to Veyra. No training or private data is involved.

Upstream [v0.11.0](https://github.com/CSSLab/maia2/releases/tag/v0.11.0) resolves to commit `230d982b1d5dece7d6c94945a5b9a09b3f4246c9`; upstream [license](https://github.com/CSSLab/maia2/blob/230d982b1d5dece7d6c94945a5b9a09b3f4246c9/LICENSE) is MIT. Its [declared dependencies](https://github.com/CSSLab/maia2/blob/230d982b1d5dece7d6c94945a5b9a09b3f4246c9/pyproject.toml) include `chess`, whose [license is GPL-3.0-or-later](https://pypi.org/project/chess/), incompatible with the PR175 MIT-only dependency instruction. This policy issue concerns incorporation, not standalone research. A complete transitive dependency and license review remains outstanding. Checkpoint rights are not independently established by the source license; obtain written clarification before distribution or product use.

Official [model registry](https://github.com/CSSLab/maia2/blob/230d982b1d5dece7d6c94945a5b9a09b3f4246c9/maia2/model.py) points to Google Drive and pins SHA-256:

- Rapid: `65aae8465eed5e65df66a24ea7370715579f9e5435098d06fe18bdb1e267e997`
- Blitz: `5090d5d0d49dc29787c08d13febbed5b2da81a18c2ddcd8a90070cd3b43c44b2`

On 2026-12-04 both official URLs failed with proxy HTTP 403, as did `drive.usercontent.google.com`; Hugging Face also returned proxy 403. CPU PyTorch 2.8.0 and upstream package installed successfully in an isolated Python 3.12 venv under `/tmp`. No weight bytes were obtained and no checksum was verified locally. Initialization, prediction, calibration, accuracy and resource measurements remain unmeasured.

To reproduce outside the blocked environment, install the pinned upstream release in a disposable environment, install CPU PyTorch 2.8.0, obtain the original public checkpoints through the official loader, and place them outside the repository as `rapid_model.pt` and `blitz_model.pt` in a local directory. Alternatively supply those public files via an approved workspace file transfer. Do not send credentials. The probe independently hashes each checkpoint before loading; only exact official bytes are accepted. It never downloads data itself once checkpoints exist.

```sh
python research/maia2-phase0/probe.py --model rapid --weights-dir /path/to/models --pgn Fischer.pgn --positions 20
python research/maia2-phase0/probe.py --model blitz --weights-dir /path/to/models --pgn Fischer.pgn --positions 20
```

The probe samples consecutive plies after move 5 from public repository PGNs at a fixed assumed 1500 Elo for both players. It checks legal, finite, normalized distributions for both sides and prints top-1 hits, mean negative log likelihood, startup time, CPU latency and peak RSS. The fixed Elo, small dependent sample, unknown overlap with training, and historical games make this a smoke test only, not a calibrated estimate of player imitation or deployment performance. It prints aggregates rather than PGNs or player names. Reproduction of exact numerical results requires pinning all transitive packages and hardware details; this experiment does not yet do so.

Preflight run without a checkpoint exits with `Missing checkpoint` before importing or invoking the model. Inference behavior remains unverified until both official files are available.
