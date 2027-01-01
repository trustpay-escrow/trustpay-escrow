WORKSPACE := $(abspath ../..)
# Stellar Soroban Testnet/Mainnet on-chain contract WASM limit (128 KiB)
WASM_LIMIT_BYTES := 131072
WASM := $(WORKSPACE)/target/wasm32v1-none/release/trustpay_escrow.wasm
WASM_OPT := $(WORKSPACE)/target/wasm32v1-none/release/trustpay_escrow.optimized.wasm

.PHONY: all build optimize test check-wasm check-wasm-abi check-wasm-size fmt clean
all: build

build:
	cargo build --locked --release --target wasm32v1-none
	@ls -l "$(WASM)"

optimize: build
	@if command -v wasm-opt >/dev/null 2>&1; then \
		wasm-opt -Oz "$(WASM)" -o "$(WASM_OPT)"; \
	else \
		npx --yes wasm-opt -Oz "$(WASM)" -o "$(WASM_OPT)"; \
	fi
	@ls -l "$(WASM_OPT)"

test:
	cargo test --locked

check-wasm: check-wasm-abi check-wasm-size

check-wasm-abi: build
	node "$(WORKSPACE)/frontend/check-escrow-wasm.mts" "$(WASM)"

check-wasm-size: optimize
	@bytes=$$(wc -c < "$(WASM_OPT)") && \
		echo "Optimized escrow WASM size is $$bytes bytes (must be below $(WASM_LIMIT_BYTES))" && \
		test "$$bytes" -lt "$(WASM_LIMIT_BYTES)"
	node "$(WORKSPACE)/frontend/check-escrow-wasm.mts" "$(WASM_OPT)"

fmt:
	cargo fmt --all

clean:
	cargo clean
