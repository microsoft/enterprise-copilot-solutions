#!/bin/bash
#
# Install Jekyll dependencies for the docs site (macOS / Linux).
# Usage: bash docs/tools/install.sh

set -e

RUBY_VERSION="3.2"

cd "$(dirname "$0")/.."

echo "==> Checking prerequisites..."

# --- Homebrew (macOS only) ---
if [[ "$OSTYPE" == darwin* ]]; then
    if ! command -v brew &> /dev/null; then
        echo "    Homebrew not found. Installing..."
        /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
        if [[ $(uname -m) == 'arm64' ]]; then
            eval "$(/opt/homebrew/bin/brew shellenv)"
        fi
    else
        echo "    Homebrew: OK"
    fi
fi

# --- Ruby ---
if ! command -v ruby &> /dev/null || [[ ! $(ruby -v) =~ ${RUBY_VERSION} ]]; then
    if [[ "$OSTYPE" == darwin* ]]; then
        echo "    Installing Ruby ${RUBY_VERSION} via Homebrew..."
        HOMEBREW_NO_AUTO_UPDATE=1 brew install ruby@${RUBY_VERSION}
        if [[ -d "/opt/homebrew/opt/ruby@${RUBY_VERSION}/bin" ]]; then
            export PATH="/opt/homebrew/opt/ruby@${RUBY_VERSION}/bin:$PATH"
        elif [[ -d "/usr/local/opt/ruby@${RUBY_VERSION}/bin" ]]; then
            export PATH="/usr/local/opt/ruby@${RUBY_VERSION}/bin:$PATH"
        fi
    else
        echo "    Ruby ${RUBY_VERSION} not found — please install it manually."
        echo "    See: https://www.ruby-lang.org/en/documentation/installation/"
        exit 1
    fi
else
    echo "    Ruby $(ruby -v | awk '{print $2}'): OK"
fi

# --- Bundler ---
if ! gem list bundler -i > /dev/null 2>&1; then
    echo "    Installing Bundler..."
    gem install bundler
else
    echo "    Bundler: OK"
fi

# --- Bundle install ---
echo "==> Installing gems..."
bundle install --quiet

echo ""
echo "==> Done. Run 'bash docs/tools/run.sh' to start the local server."
