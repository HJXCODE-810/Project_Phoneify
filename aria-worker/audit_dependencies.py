"""Audit the installed worker dependencies, with one expiring exception."""

import subprocess
import sys
from datetime import date, datetime, timezone
from importlib.metadata import version


EXCEPTION_EXPIRY = date(2027, 1, 15)


def audit_args(pillow_version, today):
    # Audit the environment used by tests, not a separately resolved dependency tree.
    args = [sys.executable, "-m", "pip_audit", "--local", "--strict", "--progress-spinner", "off"]
    # Reviewed 2026-12-23. No released fix; microphone-only ARIA never uses ImageMath.
    if pillow_version == "13.0.0" and today < EXCEPTION_EXPIRY:
        args.extend(["--ignore-vuln", "CVE-2026-137940"])
    return args


def main():
    args = audit_args(version("pillow"), datetime.now(timezone.utc).date())
    if "--ignore-vuln" in args:
        print("::warning::Temporary CVE-2026-137940 exception for Pillow 13.0.0 expires 2027-01-15 UTC (ARIA is audio-only).", flush=True)
    return subprocess.run(args, check=False).returncode


if __name__ == "__main__":
    sys.exit(main())
