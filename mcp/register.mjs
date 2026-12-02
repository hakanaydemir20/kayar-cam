// Node'da doğrudan çalıştırma için JSON içe aktarım kancası (tests/selcuk/register.mjs deseni).
// Kullanım: node --import ./mcp/register.mjs mcp/server.mjs
import { register } from 'node:module';
register('./hooks.mjs', import.meta.url);
