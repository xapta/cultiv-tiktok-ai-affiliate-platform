import { defineConfig } from 'vite';

export default defineConfig({
    publicDir: false,
    server: {
        host: '0.0.0.0',
        port: 3000,
        allowedHosts: true,
    },
    build: {
        outDir: 'public/build',
        emptyOutDir: true,
        rollupOptions: {
            input: {
                app: 'resources/js/app.js',
            },
            output: {
                entryFileNames: '[name].js',
                chunkFileNames: '[name].js',
                assetFileNames: '[name].[ext]',
            },
        },
    },
});
