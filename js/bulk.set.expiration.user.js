// ==UserScript==
// @name         肖像保护 - 批量设置授权有效期
// @namespace    http://tampermonkey.net/
// @version      2.3
// @description  面板选择日期后，从第一行起逐行模拟点击日历写入（左下角）
// @author       You
// @match        https://buyin.jinritemai.com/*
// @match        https://*.jinritemai.com/*
// @grant        none
// @run-at       document-idle
// @downloadURL https://cdn.jsdelivr.net/gh/Jouleken/Hello-World/js/bulk.set.expiration.user.js
// @updateURL https://cdn.jsdelivr.net/gh/Jouleken/Hello-World/js/bulk.set.expiration.user.js
// ==/UserScript==

(function () {
    'use strict';

    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

    function getPickers() {
        let list = document.querySelectorAll(
            '.addAuthorizeDrawer_module__dateCell___b6227 .auxo-picker-range'
        );
        if (!list.length) list = document.querySelectorAll('.auxo-picker-range');
        return Array.from(list).filter((p) => p.querySelectorAll('input').length >= 2);
    }

    function parseDate(str) {
        if (!str) return null;
        const m = String(str).trim().match(/(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
        if (!m) return null;
        const y = +m[1], mo = +m[2], d = +m[3];
        return {
            y, m: mo, d,
            title: `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
            display: `${y}/${String(mo).padStart(2, '0')}/${String(d).padStart(2, '0')}`,
        };
    }

    function getDropdown() {
        const candidates = [
            ...document.querySelectorAll('.auxo-picker-dropdown'),
            ...document.querySelectorAll('.ant-picker-dropdown'),
        ];
        return candidates.find((el) => {
            const s = window.getComputedStyle(el);
            return s.display !== 'none' && s.visibility !== 'hidden' && el.offsetParent !== null;
        }) || null;
    }

    function realClick(el) {
        if (!el) return;
        const opts = { bubbles: true, cancelable: true, view: window, buttons: 1 };
        el.dispatchEvent(new MouseEvent('mousedown', opts));
        el.dispatchEvent(new MouseEvent('mouseup', opts));
        el.dispatchEvent(new MouseEvent('click', opts));
    }

    async function closeDropdown() {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
        await sleep(40);
        if (getDropdown()) {
            document.body.click();
            await sleep(40);
        }
    }

    function findCell(dropdown, dateObj) {
        if (!dropdown || !dateObj) return null;
        let cell = dropdown.querySelector(`td[title="${dateObj.title}"]`);
        if (cell) return cell;
        cell = dropdown.querySelector(`td[title="${dateObj.display}"]`);
        if (cell) return cell;
        const want = `${dateObj.y}${String(dateObj.m).padStart(2, '0')}${String(dateObj.d).padStart(2, '0')}`;
        for (const td of dropdown.querySelectorAll('td[title]')) {
            if ((td.getAttribute('title') || '').replace(/\D/g, '') === want) return td;
        }
        return null;
    }

    function getPanelYearMonth(dropdown) {
        const header = dropdown.querySelector(
            '.auxo-picker-header-view, .ant-picker-header-view, [class*="picker-header-view"]'
        );
        if (!header) return null;
        const m = (header.textContent || '').match(/(\d{4})\D+(\d{1,2})/);
        return m ? { y: +m[1], m: +m[2] } : null;
    }

    async function clickDayInPanel(dateObj) {
        if (!dateObj) return false;
        for (let attempt = 0; attempt < 24; attempt++) {
            const dropdown = getDropdown();
            if (!dropdown) return false;

            const cell = findCell(dropdown, dateObj);
            if (cell &&
                !cell.classList.contains('auxo-picker-cell-disabled') &&
                !cell.classList.contains('ant-picker-cell-disabled')) {
                const inner =
                    cell.querySelector('.auxo-picker-cell-inner, .ant-picker-cell-inner') || cell;
                realClick(inner);
                await sleep(90);
                return true;
            }

            const cur = getPanelYearMonth(dropdown);
            const nextBtn = dropdown.querySelector(
                '.auxo-picker-header-next-btn, .ant-picker-header-next-btn, [class*="header-next-btn"]'
            );
            const prevBtn = dropdown.querySelector(
                '.auxo-picker-header-prev-btn, .ant-picker-header-prev-btn, [class*="header-prev-btn"]'
            );

            if (cur && nextBtn && prevBtn) {
                const curNum = cur.y * 12 + cur.m;
                const targetNum = dateObj.y * 12 + dateObj.m;
                if (targetNum > curNum) realClick(nextBtn);
                else if (targetNum < curNum) realClick(prevBtn);
                else realClick(nextBtn);
            } else if (nextBtn) {
                realClick(nextBtn);
            } else {
                break;
            }
            await sleep(90);
        }
        return false;
    }

    async function setOneRow(picker, startObj, endObj) {
        const inputs = picker.querySelectorAll('input');
        const startInput = inputs[0];
        const endInput = inputs[1];
        if (!startInput || !endInput) return false;

        await closeDropdown();
        picker.scrollIntoView({ block: 'center', behavior: 'instant' });
        await sleep(40);

        realClick(startInput);
        await sleep(140);
        if (!getDropdown()) {
            realClick(picker);
            await sleep(140);
        }
        if (!getDropdown()) return false;

        if (startObj) {
            if (!(await clickDayInPanel(startObj))) {
                await closeDropdown();
                return false;
            }
        }
        if (endObj) {
            if (!getDropdown()) {
                realClick(endInput);
                await sleep(140);
            }
            if (!(await clickDayInPanel(endObj))) {
                await closeDropdown();
                return false;
            }
        }

        await closeDropdown();
        const nowStart = (startInput.value || '').trim();
        const nowEnd = (endInput.value || '').trim();
        const startOk = !startObj || (nowStart.includes(String(startObj.y)) && nowStart.includes(String(startObj.d)));
        const endOk = !endObj || (nowEnd.includes(String(endObj.y)) && nowEnd.includes(String(endObj.d)));
        return startOk && endOk;
    }

    async function applyAll(startStr, endStr, statusEl) {
        const startObj = parseDate(startStr);
        const endObj = parseDate(endStr);
        if (!startObj && !endObj) return { ok: false, msg: '请先选择开始或结束时间' };

        const pickers = getPickers();
        if (!pickers.length) return { ok: false, msg: '未找到日期行，请先打开「新增授权」并添加账号' };

        let success = 0;
        const t0 = Date.now();
        for (let i = 0; i < pickers.length; i++) {
            if (statusEl) {
                statusEl.style.color = '#999';
                statusEl.textContent = `正在设置第 ${i + 1}/${pickers.length} 行…`;
            }
            try {
                if (await setOneRow(pickers[i], startObj, endObj)) success++;
            } catch (e) {
                console.warn(`第 ${i + 1} 行异常`, e);
            }
        }
        const sec = ((Date.now() - t0) / 1000).toFixed(1);
        return { ok: success > 0, msg: `完成：成功 ${success}/${pickers.length} 行，耗时 ${sec}s` };
    }

    function createPanel() {
        if (document.getElementById('portrait-batch-date-panel')) return;

        const panel = document.createElement('div');
        panel.id = 'portrait-batch-date-panel';
        panel.innerHTML = `
            <div class="pbd-header" id="pbd-drag-handle">
                <span class="pbd-title">批量设置授权有效期</span>
                <div class="pbd-actions">
                    <button class="pbd-btn-icon" id="pbd-toggle">−</button>
                    <button class="pbd-btn-icon" id="pbd-close">×</button>
                </div>
            </div>
            <div class="pbd-body">
                <div class="pbd-tip" id="pbd-tip">检测中…</div>
                <div class="pbd-row"><label>开始时间</label><input type="date" id="pbd-start" /></div>
                <div class="pbd-row"><label>结束时间</label><input type="date" id="pbd-end" /></div>
                <button class="pbd-btn primary pbd-full" id="pbd-apply">从第一行起逐行写入</button>
                <div class="pbd-status" id="pbd-status"></div>
            </div>
        `;

        const style = document.createElement('style');
        style.textContent = `
            #portrait-batch-date-panel{
                position:fixed;left:24px;bottom:24px;width:300px;background:#fff;
                border-radius:12px;box-shadow:0 8px 32px rgba(0,0,0,.18);z-index:9999999;
                font-size:13px;color:#333;font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;
                user-select:none;overflow:hidden;border:1px solid #eee;
            }
            #portrait-batch-date-panel .pbd-header{
                display:flex;align-items:center;justify-content:space-between;
                padding:10px 14px;background:linear-gradient(90deg,#ff003c,#ff4066);color:#fff;cursor:move;
            }
            #portrait-batch-date-panel .pbd-title{font-weight:600;font-size:14px}
            #portrait-batch-date-panel .pbd-actions{display:flex;gap:4px}
            #portrait-batch-date-panel .pbd-btn-icon{
                background:rgba(255,255,255,.2);border:none;color:#fff;width:24px;height:24px;
                border-radius:6px;cursor:pointer;font-size:16px;line-height:1;
                display:flex;align-items:center;justify-content:center;
            }
            #portrait-batch-date-panel .pbd-body{padding:14px}
            #portrait-batch-date-panel .pbd-tip{font-size:12px;color:#666;margin-bottom:12px;line-height:1.5}
            #portrait-batch-date-panel .pbd-row{display:flex;align-items:center;margin-bottom:10px}
            #portrait-batch-date-panel .pbd-row label{width:70px;flex-shrink:0;color:#666}
            #portrait-batch-date-panel .pbd-row input[type=date]{
                flex:1;height:32px;border:1px solid #d9d9d9;border-radius:6px;padding:0 8px;font-size:13px;outline:none;
            }
            #portrait-batch-date-panel .pbd-btn.primary{
                background:#ff003c;border:1px solid #ff003c;color:#fff;border-radius:6px;cursor:pointer;
            }
            #portrait-batch-date-panel .pbd-btn.primary:hover{background:#d60032}
            #portrait-batch-date-panel .pbd-btn:disabled{opacity:.6;cursor:not-allowed}
            #portrait-batch-date-panel .pbd-full{width:100%;height:40px;font-size:14px;font-weight:600;margin-top:4px}
            #portrait-batch-date-panel .pbd-status{margin-top:10px;font-size:12px;min-height:18px;color:#52c41a}
            #portrait-batch-date-panel.collapsed .pbd-body{display:none}
        `;
        document.head.appendChild(style);
        document.body.appendChild(panel);

        const today = new Date();
        const end = new Date();
        end.setDate(end.getDate() + 90);
        document.getElementById('pbd-start').value = today.toISOString().slice(0, 10);
        document.getElementById('pbd-end').value = end.toISOString().slice(0, 10);

        document.getElementById('pbd-apply').onclick = async () => {
            const start = document.getElementById('pbd-start').value;
            const end = document.getElementById('pbd-end').value;
            const status = document.getElementById('pbd-status');
            const btn = document.getElementById('pbd-apply');
            if (!start && !end) {
                status.style.color = '#ff4d4f';
                status.textContent = '请至少选择一个时间';
                return;
            }
            btn.disabled = true;
            btn.textContent = '写入中…';
            try {
                const result = await applyAll(start, end, status);
                status.style.color = result.ok ? '#52c41a' : '#ff4d4f';
                status.textContent = result.msg;
            } catch (e) {
                status.style.color = '#ff4d4f';
                status.textContent = '出错：' + (e.message || e);
            }
            btn.disabled = false;
            btn.textContent = '从第一行起逐行写入';
            updateTip();
        };

        document.getElementById('pbd-toggle').onclick = () => {
            panel.classList.toggle('collapsed');
            document.getElementById('pbd-toggle').textContent =
                panel.classList.contains('collapsed') ? '+' : '−';
        };
        document.getElementById('pbd-close').onclick = () => panel.remove();

        const handle = document.getElementById('pbd-drag-handle');
        let dragging = false, sx, sy, ox, oy;
        handle.onmousedown = (e) => {
            dragging = true;
            sx = e.clientX; sy = e.clientY;
            const r = panel.getBoundingClientRect();
            ox = r.left; oy = r.top;
            panel.style.right = 'auto';
            panel.style.left = ox + 'px';
            panel.style.top = oy + 'px';
            panel.style.bottom = 'auto';
            e.preventDefault();
        };
        document.addEventListener('mousemove', (e) => {
            if (!dragging) return;
            panel.style.left = ox + e.clientX - sx + 'px';
            panel.style.top = oy + e.clientY - sy + 'px';
        });
        document.addEventListener('mouseup', () => { dragging = false; });

        setInterval(updateTip, 1000);
        updateTip();
    }

    function updateTip() {
        const tip = document.getElementById('pbd-tip');
        if (!tip) return;
        const n = getPickers().length;
        tip.innerHTML = n
            ? `检测到日期行：<b style="color:#ff003c">${n}</b> 个`
            : `检测到日期行：0 个<br><span style="color:#999">请先打开「新增授权」并添加账号</span>`;
    }

    function init() {
        if (!document.getElementById('portrait-batch-date-panel')) createPanel();
    }
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => setTimeout(init, 500));
    } else {
        setTimeout(init, 500);
    }
    let lastUrl = location.href;
    setInterval(() => {
        if (location.href !== lastUrl) {
            lastUrl = location.href;
            setTimeout(init, 400);
        }
        if (!document.getElementById('portrait-batch-date-panel')) init();
    }, 1500);
})();
