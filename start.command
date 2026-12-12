#!/bin/bash
cd "$(dirname "$0")"
if ! command -v node >/dev/null; then echo "Node.js is not installed. Install the LTS version from https://nodejs.org then double-click this again."; read -p "Press Enter"; exit 1; fi
node server.js
