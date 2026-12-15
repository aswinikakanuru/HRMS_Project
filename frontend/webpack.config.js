const path = require('path');
const HtmlWebpackPlugin = require('html-webpack-plugin');
const MiniCssExtractPlugin = require('mini-css-extract-plugin');

const backendProxyTarget = 'http://127.0.0.1:8000';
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
            isProd ? MiniCssExtractPlugin.loader : 'style-loader',
            'css-loader',
            'postcss-loader',
          ],
        },
      ],
    },
    plugins: [
      new HtmlWebpackPlugin({
        template: path.resolve(__dirname, 'index.html'),
      }),
      ...(isProd
        ? [
            new MiniCssExtractPlugin({
              filename: 'assets/app.[contenthash:8].css',
            }),
          ]
        : []),
    ],
    devServer: {
      port: 5173,
      hot: true,
      historyApiFallback: true,
      proxy: proxyPaths.map(ctx => ({
        context: [ctx],
        target: backendProxyTarget,
        changeOrigin: true,
      })),
    },
    performance: {
      hints: false,
    },
  };
};
