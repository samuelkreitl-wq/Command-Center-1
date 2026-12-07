---
name: Finish the Song
description: Product scope and account-linking decision for the music-production workspace.
---

Finish the Song is integrated into Command Center under Fonzie / Creative Intelligence as its music-production workspace. The standalone artifact is retained as a fallback unless the user asks to remove it.

**Rule:** Spotify, SoundCloud, DistroKid, BandLab, and SoundBetter are manual links only for now. Do not imply accounts are connected or authenticated.

**Why:** the user changed the earlier separate-app direction and asked to move the complete music workspace into Command Center under Fonzie. They also chose manual links only, and this workspace has no Spotify or SoundCloud connector available.

**How to apply:** keep the music workspace reachable inside Command Center under Fonzie; keep provider links labeled as manual and opening official sites. Implement OAuth only if the user later asks and supplies developer-app configuration through workspace secrets.
