# Decisions of 20 Nov 2026

| # | Decision |
|---|---|
| 91 | **Session length.** Sessions last up to 24 hours (owner, 20 Nov 2026; it was 12). The idle lock stays 30 minutes, and unlocking still needs the password or a passkey. "Stay signed in on this computer (up to 24 hours)" keeps the cookie across browser restarts; its `Max-Age` is the session's remaining life, never more. Platform staff sessions stay 12 hours and support sessions at most 60 minutes. Reason: one working day plus overtime without signing in again, with the idle lock and unlock-with-password keeping an unattended desk safe (inside NIST SP 800-63B-4 AAL2). Built in `auth/rules.py` (`ABSOLUTE`). |
