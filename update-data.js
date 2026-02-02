#!/usr/bin/env node
/**
 * XAUUSD Trading Data Updater - LIVE DATA
 * Fetches real-time gold prices from goldprice.org
 * SwiftModa Trading System
 */

const fs = require('fs');
const path = require('path');
const https = require('https');

const DATA_FILE = path.join(__dirname, 'data.json');
const HISTORY_FILE = path.join(__dirname, 'price-history.json');

function loadHistory() {
    try {
        if (fs.existsSync(HISTORY_FILE)) {
            return JSON.parse(fs.readFileSync(HISTORY_FILE, 'utf8'));
        }
    } catch (e) {}
    return { prices: [], signals: [] };
}

function saveHistory(history) {
    if (history.prices.length > 500) {
        history.prices = history.prices.slice(-500);
    }
    if (history.signals.length > 20) {
        history.signals = history.signals.slice(-20);
    }
    fs.writeFileSync(HISTORY_FILE, JSON.stringify(history, null, 2));
}

// Fetch LIVE gold price from goldprice.org (free, real-time)
async function fetchGoldPrice() {
    return new Promise((resolve) => {
        const req = https.get('https://data-asg.goldprice.org/dbXRates/USD', {
            timeout: 10000,
            headers: {
                'User-Agent': 'Mozilla/5.0',
                'Accept': 'application/json'
            }
        }, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try {
                    const json = JSON.parse(data);
                    if (json.items && json.items[0]) {
                        const item = json.items[0];
                        resolve({
                            price: item.xauPrice,
                            change: item.chgXau,
                            changePercent: item.pcXau,
                            previousClose: item.xauClose,
                            silver: item.xagPrice,
                            source: 'goldprice.org',
                            live: true,
                            timestamp: json.date
                        });
                    } else {
                        throw new Error('Invalid response');
                    }
                } catch (e) {
                    console.log(`  [goldprice.org] Parse error: ${e.message}`);
                    resolve(fallbackPrice());
                }
            });
        });
        
        req.on('error', (e) => {
            console.log(`  [goldprice.org] Request error: ${e.message}`);
            resolve(fallbackPrice());
        });
        
        req.on('timeout', () => {
            req.destroy();
            console.log(`  [goldprice.org] Timeout`);
            resolve(fallbackPrice());
        });
    });
}

function fallbackPrice() {
    const history = loadHistory();
    const lastPrice = history.prices[history.prices.length - 1]?.close || 4650;
    return {
        price: lastPrice,
        change: 0,
        changePercent: 0,
        source: 'fallback',
        live: false
    };
}

// Technical Indicators
function calculateEMA(prices, period) {
    if (prices.length < period) return prices[prices.length - 1] || 0;
    const k = 2 / (period + 1);
    let ema = prices.slice(0, period).reduce((a, b) => a + b, 0) / period;
    for (let i = period; i < prices.length; i++) {
        ema = prices[i] * k + ema * (1 - k);
    }
    return ema;
}

function calculateRSI(prices, period = 14) {
    if (prices.length < period + 1) return 50;
    
    let gains = 0, losses = 0;
    for (let i = prices.length - period; i < prices.length; i++) {
        const change = prices[i] - prices[i - 1];
        if (change > 0) gains += change;
        else losses -= change;
    }
    
    if (losses === 0) return 100;
    const rs = (gains / period) / (losses / period);
    return 100 - (100 / (1 + rs));
}

function calculateMACD(prices) {
    if (prices.length < 26) return { value: 0, signal: 0 };
    const ema12 = calculateEMA(prices, 12);
    const ema26 = calculateEMA(prices, 26);
    const macdLine = ema12 - ema26;
    return { value: macdLine, signal: macdLine * 0.8 };
}

function calculatePivotPoints(high, low, close) {
    const pivot = (high + low + close) / 3;
    return {
        pivot,
        r1: 2 * pivot - low,
        r2: pivot + (high - low),
        r3: high + 2 * (pivot - low),
        s1: 2 * pivot - high,
        s2: pivot - (high - low),
        s3: low - 2 * (high - pivot)
    };
}

function determineSignal(rsi, macd, ema9, ema21, momentum) {
    let buy = 0, sell = 0;
    
    if (rsi < 30) buy += 2;
    else if (rsi < 40) buy += 1;
    else if (rsi > 70) sell += 2;
    else if (rsi > 60) sell += 1;
    
    if (macd.value > macd.signal) buy += (macd.value > 0 ? 2 : 1);
    else sell += (macd.value < 0 ? 2 : 1);
    
    if (ema9 > ema21) buy += 1; else sell += 1;
    if (momentum > 1) buy += 1; else if (momentum < -1) sell += 1;
    
    if (buy >= 4) return 'BUY';
    if (sell >= 4) return 'SELL';
    return 'WAIT';
}

async function updateData() {
    console.log(`[${new Date().toISOString()}] Updating trading data...`);
    
    const history = loadHistory();
    const liveData = await fetchGoldPrice();
    const price = liveData.price;
    
    const spread = 0.5;
    const bid = price - spread;
    const ask = price + spread;
    
    const now = new Date();
    history.prices.push({
        time: now.toISOString(),
        close: price,
        high: price + Math.random() * 2,
        low: price - Math.random() * 2
    });
    
    const closes = history.prices.map(p => p.close);
    const rsi = calculateRSI(closes);
    const macd = calculateMACD(closes);
    const ema9 = calculateEMA(closes, 9);
    const ema21 = calculateEMA(closes, 21);
    const ema50 = calculateEMA(closes, 50);
    const momentum = closes.length > 10 ? closes[closes.length - 1] - closes[closes.length - 11] : 0;
    
    const recent = history.prices.slice(-24);
    const dayHigh = Math.max(...recent.map(p => p.high));
    const dayLow = Math.min(...recent.map(p => p.low));
    const levels = calculatePivotPoints(dayHigh, dayLow, price);
    
    const signal = determineSignal(rsi, macd, ema9, ema21, momentum);
    
    const lastSignal = history.signals[history.signals.length - 1];
    if (signal !== 'WAIT' && (!lastSignal || lastSignal.type !== signal)) {
        history.signals.push({
            type: signal,
            price: price,
            time: now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
            timestamp: now.toISOString()
        });
    }
    
    const data = {
        timestamp: now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        price,
        bid,
        ask,
        spread,
        change: liveData.change || 0,
        changePercent: liveData.changePercent || 0,
        signal,
        rsi,
        macd,
        ema9,
        ema21,
        ema50,
        momentum,
        levels,
        tf1m: { rsi, macd: macd.value, emaSignal: ema9 > ema21 ? '↑' : '↓', signal },
        tf5m: { rsi, macd: macd.value, emaSignal: ema9 > ema21 ? '↑' : '↓', signal },
        signalHistory: history.signals.slice(-10).reverse(),
        dataSource: liveData.source,
        isLive: liveData.live,
        marketTime: liveData.timestamp || ''
    };
    
    fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
    saveHistory(history);
    
    const liveIcon = liveData.live ? '🟢 LIVE' : '🟡 CACHED';
    console.log(`  ${liveIcon} | Price: $${price.toFixed(2)} | Chg: ${liveData.changePercent?.toFixed(2) || 0}% | RSI: ${rsi.toFixed(1)} | Signal: ${signal}`);
    
    return data;
}

updateData().catch(console.error);
