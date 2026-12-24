# Security

Thrift Trail stores finds and visited-store preferences in browser local storage.
Nearby lookup sends the device coordinates to OpenStreetMap's Overpass service;
the app does not persist the coordinates. The deployment-neutral
`security-policy.json` documents a restrictive CSP. The app also uses bounded
lookup responses, validated saved records, and HTML escaping for user-controlled
text.

Report suspected vulnerabilities privately to the repository maintainers
through GitHub. Include affected paths, reproduction steps, and impact; avoid
publishing sensitive details before a fix is available.
