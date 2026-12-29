# Nikto report workbench

The Reports area is a frontend-only report viewer. It accepts JSON and plain-text
Nikto reports up to 2 MB, parses the imported content, and stores imported reports
in this browser's localStorage. It does not call scan endpoints or execute a scanner.

The text parser extracts observation lines and reads the target hostname/IP
header when present. JSON import supports a report object with `target` or `host`
and a `findings` or `vulnerabilities` array. Findings preserve their supplied title
and severity where recognized. Text-severity labels are heuristic display hints,
not vendor severity or CVSS ratings.

The built-in fixture is clearly marked as synthetic test data and uses the reserved
`.invalid` hostname and documentation IP range. It is not a real scan result.
Exports create JSON containing parsed fields plus raw text, or a TXT file containing
the original imported raw report.

Imported data is local to this browser profile and is not synchronized, encrypted,
or backed up by this feature. Clear browser storage and reports will be lost.

Imported content is not independently verified; the viewer does not create scan results.
