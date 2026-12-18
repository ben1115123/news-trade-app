# Prompt for the trading-repo Claude Code agent: VPS security updates and reboot

Paste everything below the line into Claude Code in the trading repo. It plans first and **stops for Ben's go-ahead** before changing anything.

---

**Task:** the VPS (`ubuntu@trading-bot`, Ubuntu 22.04.5, Oracle aarch64) shows "System restart required", 45 pending updates (14 standard security updates), and 4 ESM security updates. Plan and, only after Ben approves, apply the **22.04 security and standard updates plus one reboot**, with the least risk to the v2 measurement.

## Red lines (unchanged from the pusher work)

- The bot code and image are frozen (image 667f6579, code 9c30935). No rebuild, no `docker compose build/pull`, no code changes, no exec into the container.
- **No release upgrade:** do not run `do-release-upgrade` (24.04 is a separate project for after v2).
- No IG calls, no new ports, and no secrets printed (`.env`, `/etc/status-pusher/env`: `grep -c` / `stat` only).
- **Timing:** only while the FX market is closed. That's **Saturday**, or Sunday before ~20:00Z, never inside the Asian day. If that conflicts with the deploy-window rules, the stricter rule wins.
- Gate everything on Ben's explicit **`go`**. Stop and report if anything is unexpected.

## Phase 1: Read-only plan (now, changes nothing)

1. `apt list --upgradable` grouped into kernel, docker/containerd, openssh, libc/openssl, and other. Flag anything that restarts Docker (`docker-ce`, `containerd.io`) or needs config prompts.
2. `cat /var/run/reboot-required.pkgs`, `uname -r` and the installed kernels.
3. **Will everything come back by itself after a reboot?** Check, read-only:
   - the `bot` (and nginx) containers' `RestartPolicy` (`docker inspect -f '{{.HostConfig.RestartPolicy.Name}}'`)
   - `systemctl is-enabled docker`
   - the cron files: `trading-watchdog`, `trading-feed-watchdog`, `status-pusher`
   - anything else started by hand
4. **v2 impact:** a reboot changes the bot's `StartedAt`. Check how the v2 rules, the fault function and the daily summary treat a container restart while the market is closed. Is it neutral (not a fault, not a skip), and does `restart_count` reset or carry? Say what the status pusher and the 07:00 summary will report afterwards.
5. **Backup:** confirm a recent DB backup or copy exists, or take one with `mode=ro` / the usual backup script. Record the md5s of the cron files and the compose file.
6. Write the plan: exact commands, the time slot (a Saturday UTC slot), expected downtime, the post-checks, and the rollback (boot the previous kernel from GRUB; keep packages pinned if one breaks).

**STOP.** Show the plan and wait for Ben's `go`.

## Phase 2: Apply (only after `go`, only in the market-closed slot)

1. Pre-snapshot: bot `StartedAt` / `RestartCount` / image, `docker ps`, the cron md5s, and `df -h /` (keep at least 3 GB free).
2. `sudo apt-get update && sudo apt-get -y upgrade` (no `dist-upgrade` / `full-upgrade` unless the plan justified a specific held-back package). If a dpkg config prompt appears, keep the local version and report it.
3. `sudo reboot`, then reconnect when SSH returns.
4. **Post-checks:**
   - new kernel running
   - `docker ps`: bot and nginx up, the **same image 667f6579**
   - bot logs show a clean start, no ERROR lines
   - all cron files unchanged (md5)
   - the status pusher runs at the next 2-minute mark and the app shows Live (Ben checks)
   - feed_watchdog runs at the next :07/:22/:37/:52
   - `/var/run/reboot-required` is gone
5. Log it in `docs/OPERATIONS_LOG.md`: packages updated, kernel before and after, downtime, and the bot's new `StartedAt`.

## Report

What changed, how long the bot was down, whether every check passed, and anything left over (e.g. ESM-only packages, held-back packages).
