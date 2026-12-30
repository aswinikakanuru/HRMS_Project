const fs = require('fs');
const path = require('path');
const webpack = require('webpack');
const HtmlWebpackPlugin = require('html-webpack-plugin');
const MiniCssExtractPlugin = require('mini-css-extract-plugin');

function loadEnvFile(filePath) {
  const parsed = {};
  if (!fs.existsSync(filePath)) return parsed;
  const lines = fs.readFileSync(filePath, 'utf-8').split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    parsed[key] = val;
  }
  return parsed;
}

const fileEnv = loadEnvFile(path.resolve(__dirname, '.env'));

const getEnv = (key, fallback = '') =>
  (process.env[key] !== undefined ? process.env[key] : fileEnv[key]) ?? fallback;

const backendUrl = String(
  getEnv('REACT_APP_API_URL') || getEnv('REACT_APP_BACKEND_URL') || ''
).trim().replace(/\/+$/, '');
if (!backendUrl) {
  throw new Error('REACT_APP_API_URL is not configured in frontend/.env');
}

const rawFrontendPort = String(getEnv('FRONTEND_PORT') || '').trim();
const frontendPort = parseInt(rawFrontendPort, 10);
if (!rawFrontendPort || !Number.isInteger(frontendPort) || frontendPort < 1 || frontendPort > 65535) {
  throw new Error('FRONTEND_PORT must be configured as a valid port in frontend/.env');
}

const proxyPaths = [
  '/auth',
  '/employees',
  '/attendance',
  '/leaves',
  '/wfh',
  '/notifications',
  '/dashboard',
  '/holidays',
  '/helpdesk',
  '/engage',
  '/performance',
  '/departments',
  '/designations',
  '/shifts',
  '/static',
  '/api',
];

module.exports = (env, argv) => {
  const isProd = argv.mode === 'production';
  return {
    entry: path.resolve(__dirname, 'src', 'main.jsx'),
    output: {
      path: path.resolve(__dirname, 'dist'),
      filename: isProd ? 'assets/app.[contenthash:8].js' : 'assets/app.js',
      publicPath: '/',
      clean: true,
    },
    resolve: {
      extensions: ['.js', '.jsx'],
    },
    module: {
      rules: [
        {
          test: /\.(js|jsx)$/,
          exclude: /node_modules/,
          use: {
            loader: 'babel-loader',
            options: {
              presets: [
                ['@babel/preset-env', { targets: 'defaults' }],
                ['@babel/preset-react', { runtime: 'automatic' }],
              ],
            },
          },
        },
        {
          test: /\.css$/,
          use: [
            MiniCssExtractPlugin.loader,
            'css-loader',
            'postcss-loader',
          ],
        },
      ],
    },
    plugins: [
      new webpack.DefinePlugin({
        'process.env.REACT_APP_API_URL': JSON.stringify(backendUrl),
      }),
      new HtmlWebpackPlugin({
        template: path.resolve(__dirname, 'index.html'),
      }),
      new MiniCssExtractPlugin({
        filename: isProd ? 'assets/app.[contenthash:8].css' : 'assets/app.css',
      }),
    ],
    devServer: {
      port: frontendPort,
      hot: true,
      historyApiFallback: true,
      proxy: proxyPaths.map(ctx => ({
        context: [ctx],
        target: backendUrl,
        changeOrigin: true,
      })),
    },
    performance: {
      hints: false,
    },
  };
};
