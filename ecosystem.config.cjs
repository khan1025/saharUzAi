/**
 * SAHAR.UZ Production PM2 Process Manager Configuration
 * Ensures 24/7/365 uninterrupted bot & backend availability
 * 
 * Slogan: "Sahardan arzon narxlar!"
 * Target Bot: @saharUz_bot
 */

module.exports = {
  apps: [
    {
      name: 'sahar-bot',
      script: 'dist/server.cjs',
      instances: 1, // Single instance to guarantee strict Telegram polling exclusivity & avoid 409 conflicts
      autorestart: true,
      watch: false,
      max_memory_restart: '650M',
      restart_delay: 2000,
      exp_backoff_restart_delay: 200,
      max_restarts: 50,
      min_uptime: '10s',
      kill_timeout: 5000,
      listen_timeout: 15000,
      env: {
        NODE_ENV: 'production',
        PORT: 3000,
      },
      error_file: './logs/sahar-pm2-err.log',
      out_file: './logs/sahar-pm2-out.log',
      merge_logs: true,
      time: true,
    },
  ],
};
