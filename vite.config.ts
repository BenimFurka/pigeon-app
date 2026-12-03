import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig, searchForWorkspaceRoot } from 'vite';

export default defineConfig(({ mode }) => {
	const isProduction = mode === 'production';

	return {
		plugins: [sveltekit()],
		server: {
			host: '0.0.0.0',
			port: 1420,
			strictPort: true,
			allowedHosts: [],
			fs: {
				allow: [searchForWorkspaceRoot(process.cwd())]
			}
		},
		preview: {
			host: '0.0.0.0',
			port: 1420,
			strictPort: true
		},
		resolve: {
			dedupe: ['svelte']
		},
		environments: {
			client: {
				resolve: {
					conditions: [
						'svelte',
						'browser',
						'module',
						'import',
						'default',
						'development|production'
					]
				}
			}
		},
		css: {
			preprocessorOptions: {
				scss: {
					api: 'modern'
				}
			}
		},
		build: {
			sourcemap: !isProduction,
			minify: 'esbuild'
		}
	};
});
