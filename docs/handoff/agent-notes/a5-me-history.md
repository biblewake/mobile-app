# Streak and Activity History

Branch `codex/phase45-me`, code snapshot `829986a`. A0 integrates with Me and Daily Goals. Existing routes remain intact.

- Page 65 uses the existing server progress hook and owner-filtered active days for the selected month. The calendar starts on Monday. Past days remain visible after a streak ends.
- Page 71 reads authenticated owner rows using the SELECT policy in migration 015. The timeline groups by recorded local date, with the original time zone for the clock. It requests individual score, mode and outcome fields. Test alarms are excluded. No schema changes.
- The older activities button pages by local date, completion timestamp and session ID. The detail panel stays inside Journal. Missing scores and unavailable references are omitted. Only settled sessions appear. The sync notice covers pending activities.
- Focused tests passed for month boundaries, score handling and the two legacy-writer guards. A0 owns integrated QA. No browser or device previews. Next, verify the timeline queries against a populated test account, including filtering, paging, account changes, offline retry and large type.
