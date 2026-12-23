WORKSPACE := $(abspath ../..)
WASM_LIMIT_BYTES := 49152
WASM := $(WORKSPACE)/target/wasm32v1-none/release/trustpay_escrow.wasm

.PHONY: all build test check-wasm check-wasm-abi check-wasm-size fmt clean
all: build

build:
	cargo build --locked --release --target wasm32v1-none
	@ls -l "$(WASM)"

test:
	cargo test --locked

check-wasm: check-wasm-abi check-wasm-size

check-wasm-abi: build
	node "$(WORKSPACE)/frontend/check-escrow-wasm.mts" "$(WASM)"

check-wasm-size: build
	@bytes=$$(wc -c < "$(WASM)") && \
		echo "Escrow WASM size is $$bytes bytes (must be below $(WASM_LIMIT_BYTES))" && \
		test "$$bytes" -lt "$(WASM_LIMIT_BYTES)"

fmt:
	cargo fmt --all

clean:
	cargo clean
