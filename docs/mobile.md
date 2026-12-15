# Gota on a phone

The web app comes first. This is what a phone version would take. Written on 15 December 2026.

## What already helps

- The server has its own interface to the web pages, so another client can use it.
- The parsers are plain JavaScript and run on the server: a phone only has to send the PDF.
- Screens are already in Portuguese and English.

## The real question: where the server runs

Today it runs on one computer, with the database beside it. A phone needs to reach it.

| Choice | Effect |
| --- | --- |
| Home network only | Nothing on the internet; works only at home, with the computer on |
| Private network (a VPN) | Works anywhere for the owner's devices; the computer must stay on |
| Hosted server | Always available; health data is on the internet, with the security and legal duties that brings |
| All on the phone | No server; a large rewrite of storage, and each phone holds its own copy |

## Steps, cheapest first

1. **Screens that work on a phone** (GOTA-55).
2. **Installable web app** (GOTA-56): an icon on the home screen. Needs HTTPS.
3. **Native app** (GOTA-57), for example with Expo: worth it only for what a web app does badly,
   such as dependable notifications, the camera for scans, or publishing in the app stores. Stores
   have extra rules for health data.

Recommendation: do 1 now, decide where the server runs before 2, and leave 3 until 2 falls short.
