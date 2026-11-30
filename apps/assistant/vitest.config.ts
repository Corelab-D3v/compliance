import tsconfigPaths from "vite-tsconfig-paths";
import { defineConfig } from "vitest/config";

export default defineConfig({
	plugins: [tsconfigPaths()],
	test: {
		environment: "node",
		globals: true,
		// Envs dummy: os testes usam fakes, nunca chamam a NVIDIA nem o Qdrant
		env: {
			NODE_ENV: "test",
			NVIDIA_API_KEY: "test-key",
			ASK_RATE_LIMIT_MAX: "3",
			SPEECH_RATE_LIMIT_MAX: "2",
			INTERNAL_API_KEY: "test-internal-key-0123456789abcdef",
		},
		exclude: ["**/node_modules/**", "**/dist/**"],
		coverage: {
			provider: "v8",
			reporter: ["text"],
			exclude: ["**/node_modules/**", "**/dist/**", "**/scripts/**"],
		},
	},
});
