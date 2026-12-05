# Measurements

Taken on 2026-12-01 on one TV (LG 55QNED80T6B, webOS 10.3.2) with the private build of that day, **not** repeated on this public copy. Sources: `/proc/meminfo`, per-process `/proc` data, and foreground state over SSAP. These are single-device observations, not a benchmark.

| Measurement | Result |
|---|---|
| Available memory, idle on LG's own home screen | 274 MB |
| Available memory, this launcher with the photo background | 275 MB |
| Launcher idle CPU / resident memory | 0.3% of one core / 58 MB |
| Video background instead of photo | about 75 MB more RAM; hardware decoder about 70 MB of graphics memory |
| Time to foreground, this launcher | about 1.5 s |
| Time to foreground, LG home screen | about 1.5 s while resident; about 13.6 s after eviction (3 of 5 runs) |
| Out-of-memory kills observed | 0 |

**What this does and does not show.** The launcher costs about the same available memory as the stock home screen. It does not make other apps faster, and no such claim is made. The video background is expensive enough that the photo is the default.

Deliberately not done: "RAM cleaner" tricks, dropping caches, killing system processes or editing system files.
