#!/bin/sh
# Copies the pages in .github/wiki to the wiki of the repository.
# GitHub makes the wiki only after its first page is saved in the browser:
# open https://github.com/mvplab-ai/telloffice/wiki, click "Create the first page", and save it. Then run this script.
set -e
root=$(cd "$(dirname "$0")/.." && pwd)
tmp=$(mktemp -d)
git clone --quiet https://github.com/mvplab-ai/telloffice.wiki.git "$tmp"
cp "$root"/.github/wiki/*.md "$tmp"/
cd "$tmp"
# The wiki commit takes the same author as this repository, not the global one.
git config user.name "$(git -C "$root" config user.name)"
git config user.email "$(git -C "$root" config user.email)"
git add -A
if git diff --cached --quiet; then echo "The wiki is already up to date."; exit 0; fi
git commit --quiet -m "Update the wiki from .github/wiki"
git push --quiet
echo "The wiki is updated: https://github.com/mvplab-ai/telloffice/wiki"
