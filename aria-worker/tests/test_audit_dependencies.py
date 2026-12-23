import sys
import unittest
from datetime import date
from pathlib import Path
from unittest.mock import patch, Mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import audit_dependencies


class AuditPolicyTests(unittest.TestCase):
    def test_only_known_version_is_temporarily_exempt(self):
        args = audit_dependencies.audit_args("13.0.0", date(2026, 12, 23))
        self.assertEqual(args[-2:], ["--ignore-vuln", "CVE-2026-137940"])
        self.assertIn("--strict", args)
        self.assertIn("--local", args)
        for version in ("12.2.0", "13.0.1", "13.1.0"):
            self.assertNotIn("--ignore-vuln", audit_dependencies.audit_args(version, date(2026, 12, 23)))

    def test_expiration_restores_full_audit(self):
        for today in (date(2027, 1, 15), date(2027, 1, 16)):
            self.assertNotIn("--ignore-vuln", audit_dependencies.audit_args("13.0.0", today))

    def test_audit_failure_is_propagated(self):
        with patch.object(audit_dependencies, "version", return_value="13.1.0"), \
                patch.object(audit_dependencies.subprocess, "run", return_value=Mock(returncode=1)):
            self.assertEqual(audit_dependencies.main(), 1)
