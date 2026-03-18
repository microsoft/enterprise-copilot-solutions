#!/bin/bash
#
# Run a local Jekyll dev server with live reload.
# Usage: bash docs/tools/run.sh [-H host] [-p]

cd "$(dirname "$0")/.."

command="bundle exec jekyll serve --livereload"
host="127.0.0.1"
prod=false

help() {
  echo "Usage: bash docs/tools/run.sh [options]"
  echo
  echo "  -H, --host [HOST]    Host to bind to (default: 127.0.0.1)"
  echo "  -p, --production     Build in production mode"
  echo "  -h, --help           Show this help"
}

while (($#)); do
  case "$1" in
    -H|--host)   host="$2"; shift 2 ;;
    -p|--production) prod=true; shift ;;
    -h|--help)   help; exit 0 ;;
    *)           echo "Unknown option: $1"; help; exit 1 ;;
  esac
done

command="$command -H $host"

if $prod; then
  command="JEKYLL_ENV=production $command"
fi

echo -e "\n> $command\n"
eval "$command"
