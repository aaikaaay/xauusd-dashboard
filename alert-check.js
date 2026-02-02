#!/usr/bin/env node
/**
 * XAUUSD Alert Checker
 * Checks for trading signals and outputs alerts
 * SwiftModa Trading System
 */

const fs = require('fs');
const path = require('path');

const DATA_FILE = path.join(__dirname, 'data.json');
const ALERT_STATE_FILE = path.join(__dirname, 'alert-state.json');

function loadAlertState() {
    try {
        if (fs.existsSync(ALERT_STATE_FILE)) {
            return JSON.parse(fs.readFileSync(ALERT_STATE_FILE, 'utf8'));
        }
    } catch (e) {}
    return { lastSignal: null, lastAlertTime: null, alertedLevels: [] };
}

function saveAlertState(state) {
    fs.writeFileSync(ALERT_STATE_FILE, JSON.stringify(state, null, 2));
}

function checkAlerts() {
    if (!fs.existsSync(DATA_FILE)) {
        console.log('NO_ALERT: Data file not found');
        return;
    }
    
    const data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    const state = loadAlertState();
    const alerts = [];
    
    const price = data.price;
    const signal = data.signal;
    const rsi = data.rsi;
    const levels = data.levels;
    
    // Check for signal change
    if (signal !== 'WAIT' && signal !== state.lastSignal) {
        alerts.push({
            type: 'SIGNAL',
            priority: 'HIGH',
            message: `🚨 **${signal} SIGNAL** on XAUUSD!\n\n` +
                `💰 Price: $${price.toFixed(2)}\n` +
                `📊 RSI: ${rsi.toFixed(1)}\n` +
                `📈 MACD: ${data.macd.value > data.macd.signal ? 'Bullish' : 'Bearish'}\n` +
                `📉 EMA: ${data.ema9 > data.ema21 ? '9 > 21 (Bullish)' : '21 > 9 (Bearish)'}\n\n` +
                `⏰ Time: ${data.timestamp}`
        });
        state.lastSignal = signal;
    }
    
    // Check RSI extremes
    if (rsi < 25 && !state.alertedLevels.includes('rsi_oversold')) {
        alerts.push({
            type: 'RSI',
            priority: 'MEDIUM',
            message: `📉 **RSI OVERSOLD** on XAUUSD!\n\nRSI: ${rsi.toFixed(1)} (Extreme oversold)\nPrice: $${price.toFixed(2)}\n\nPotential reversal zone 👀`
        });
        state.alertedLevels.push('rsi_oversold');
    } else if (rsi > 75 && !state.alertedLevels.includes('rsi_overbought')) {
        alerts.push({
            type: 'RSI',
            priority: 'MEDIUM',
            message: `📈 **RSI OVERBOUGHT** on XAUUSD!\n\nRSI: ${rsi.toFixed(1)} (Extreme overbought)\nPrice: $${price.toFixed(2)}\n\nPotential reversal zone 👀`
        });
        state.alertedLevels.push('rsi_overbought');
    } else if (rsi > 35 && rsi < 65) {
        // Reset RSI alerts when back to neutral
        state.alertedLevels = state.alertedLevels.filter(l => !l.startsWith('rsi_'));
    }
    
    // Check key level approaches (within 0.5 of level)
    const levelChecks = [
        { name: 'S1', value: levels.s1, type: 'Support' },
        { name: 'S2', value: levels.s2, type: 'Support' },
        { name: 'R1', value: levels.r1, type: 'Resistance' },
        { name: 'R2', value: levels.r2, type: 'Resistance' },
        { name: 'Pivot', value: levels.pivot, type: 'Pivot' }
    ];
    
    for (const level of levelChecks) {
        const distance = Math.abs(price - level.value);
        const levelKey = `level_${level.name}`;
        
        if (distance < 1 && !state.alertedLevels.includes(levelKey)) {
            alerts.push({
                type: 'LEVEL',
                priority: 'LOW',
                message: `🎯 **APPROACHING ${level.name}** on XAUUSD!\n\n` +
                    `Price: $${price.toFixed(2)}\n` +
                    `${level.type}: $${level.value.toFixed(2)}\n` +
                    `Distance: $${distance.toFixed(2)}`
            });
            state.alertedLevels.push(levelKey);
        } else if (distance > 3) {
            // Reset level alert when price moves away
            state.alertedLevels = state.alertedLevels.filter(l => l !== levelKey);
        }
    }
    
    // Save updated state
    saveAlertState(state);
    
    // Output alerts (highest priority first)
    if (alerts.length > 0) {
        const highPriority = alerts.filter(a => a.priority === 'HIGH');
        if (highPriority.length > 0) {
            console.log(highPriority[0].message);
        } else {
            console.log(alerts[0].message);
        }
    } else {
        console.log('NO_ALERT');
    }
}

checkAlerts();
