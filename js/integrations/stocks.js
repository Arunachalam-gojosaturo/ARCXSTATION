/**
 * TradingView Market Panel (preserved from SK Vision).
 */
export const MARKET_SYMS = Object.freeze([
  ['Apple', 'NASDAQ:AAPL'],
  ['Nvidia', 'NASDAQ:NVDA'],
  ['Tesla', 'NASDAQ:TSLA'],
  ['Bitcoin', 'BITSTAMP:BTCUSD'],
  ['Ethereum', 'BITSTAMP:ETHUSD'],
  ['USD/INR', 'FX_IDC:USDINR'],
  ['Gold', 'TVC:GOLD'],
  ['Crude oil', 'TVC:USOIL']
]);

export const INDIA_SYMS = Object.freeze([
  ['NIFTY 50', 'NSE:NIFTY'],
  ['Bank Nifty', 'NSE:BANKNIFTY'],
  ['Reliance', 'NSE:RELIANCE'],
  ['TCS', 'NSE:TCS'],
  ['HDFC Bank', 'NSE:HDFCBANK']
]);

export function loadStockChart(panelEl, sym, name) {
  panelEl.querySelector('.stTitle').textContent = name || sym;
  panelEl.querySelector('.stf').src =
    `https://s.tradingview.com/widgetembed/?symbol=${encodeURIComponent(sym)}&interval=D&theme=dark&style=1&locale=in&hidesidetoolbar=1&symboledit=1&saveimage=0&withdateranges=1`;
}

export function loadStockOverview(panelEl) {
  panelEl.querySelector('.stTitle').textContent = 'Markets';
  const cfg = {
    colorTheme: 'dark',
    dateRange: '1D',
    showChart: true,
    locale: 'en',
    isTransparent: false,
    width: '100%',
    height: '100%',
    tabs: [
      { title: 'US', symbols: [{ s: 'NASDAQ:AAPL', d: 'Apple' }, { s: 'NASDAQ:NVDA', d: 'Nvidia' }, { s: 'NASDAQ:MSFT', d: 'Microsoft' }, { s: 'NASDAQ:TSLA', d: 'Tesla' }] },
      { title: 'Crypto', symbols: [{ s: 'BITSTAMP:BTCUSD', d: 'Bitcoin' }, { s: 'BITSTAMP:ETHUSD', d: 'Ethereum' }] },
      { title: 'Forex & Gold', symbols: [{ s: 'FX_IDC:USDINR', d: 'USD/INR' }, { s: 'FX:EURUSD', d: 'EUR/USD' }, { s: 'TVC:GOLD', d: 'Gold' }, { s: 'TVC:USOIL', d: 'Crude oil' }] }
    ]
  };
  panelEl.querySelector('.stf').src =
    `https://s.tradingview.com/embed-widget/market-overview/?locale=en#${encodeURIComponent(JSON.stringify(cfg))}`;
}
