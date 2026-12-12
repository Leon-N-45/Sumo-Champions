/**
 * スモチャン管理部屋：スプシの数式をアプリの中で計算する（kanri.js から使う）
 *
 *   裏方（server/kanri/kanri.gs）が、数式の列ごとに各行の数式を R1C1 の形で送ってくる（sheets[表].r1c1）。
 *   R1C1 は「同じ行の6つ左」のように行に関係なく同じ文字になるので、どの行・新しい行にもそのまま使える。
 *
 *   よく使う関数だけ分かる（IF・ROUND・MAX など）。分からない関数・ほかのシートを見る式は「使えない」とし、
 *   その列はスプシに計算を頼む（kanri.gs の calc）。
 *   読み込んだ時に、今ある全部の行で計算してスプシの表示と比べ、1つでも違う列はアプリでは計算しない（自分で確かめる）。
 */
const Formula = (() => {
    class Unsupported extends Error {}

    // ---------- 字句 ----------
    function tokenize(src) {
        const t = [];
        let i = 0;
        const s = src.replace(/^=/, '');
        while (i < s.length) {
            const c = s[i];
            if (/\s/.test(c)) { i++; continue; }
            if (c === '"') {
                let j = i + 1, str = '';
                while (j < s.length) { if (s[j] === '"') { if (s[j + 1] === '"') { str += '"'; j += 2; continue; } break; } str += s[j++]; }
                t.push({ k: 'str', v: str }); i = j + 1; continue;
            }
            if (c === "'" || /[^\x00-\x7f]/.test(c)) throw new Unsupported('ほかのシート');   // 'シート名'!A1 など
            let m;
            // R1C1 の参照（R[1]C[-2]・RC・R5C3・C[-1] だけの列・R[0] だけの行）。範囲は : でつなぐ
            if ((m = s.slice(i).match(/^(R(\[-?\d+\]|\d+)?C(\[-?\d+\]|\d+)?|R(\[-?\d+\]|\d+)|C(\[-?\d+\]|\d+))(?![A-Za-z(_])/i))) {
                t.push({ k: 'ref', v: m[0].toUpperCase() }); i += m[0].length; continue;
            }
            if ((m = s.slice(i).match(/^\d+(\.\d+)?([eE][+-]?\d+)?/))) { t.push({ k: 'num', v: parseFloat(m[0]) }); i += m[0].length; continue; }
            if ((m = s.slice(i).match(/^[A-Za-z_][A-Za-z0-9_.]*/))) {
                const w = m[0].toUpperCase();
                i += m[0].length;
                if (s[i] === '!') throw new Unsupported('ほかのシート');
                if (w === 'TRUE' || w === 'FALSE') { t.push({ k: 'bool', v: w === 'TRUE' }); continue; }
                if (s[i] === '(') { t.push({ k: 'fn', v: w.replace(/^_XLFN\./, '') }); continue; }
                throw new Unsupported('名前付きの範囲: ' + w);
            }
            const two = s.slice(i, i + 2);
            if (two === '<>' || two === '<=' || two === '>=') { t.push({ k: 'op', v: two }); i += 2; continue; }
            if ('+-*/^&=<>%(),:;{}'.includes(c)) { t.push({ k: 'op', v: c === ';' ? ',' : c }); i++; continue; }
            throw new Unsupported('知らない字: ' + c);
        }
        return t;
    }

    // ---------- 構文（優先順位：比較 < & < +- < */ < ^ < 単項 < %） ----------
    function parse(tokens) {
        let p = 0;
        const peek = () => tokens[p], next = () => tokens[p++];
        const isOp = (v) => peek() && peek().k === 'op' && peek().v === v;
        const expect = (v) => { if (!isOp(v)) throw new Unsupported('式の形'); p++; };
        function bin(sub, ops) {
            return () => {
                let a = sub();
                while (peek() && peek().k === 'op' && ops.includes(peek().v)) { const o = next().v; a = { t: 'bin', o, a, b: sub() }; }
                return a;
            };
        }
        const primary = () => {
            const k = next();
            if (!k) throw new Unsupported('式の形');
            if (k.k === 'num') return { t: 'lit', v: k.v };
            if (k.k === 'str') return { t: 'lit', v: k.v };
            if (k.k === 'bool') return { t: 'lit', v: k.v };
            if (k.k === 'ref') {
                if (isOp(':')) { p++; const e = next(); if (!e || e.k !== 'ref') throw new Unsupported('範囲'); return { t: 'range', a: k.v, b: e.v }; }
                return { t: 'ref', v: k.v };
            }
            if (k.k === 'fn') {
                expect('(');
                const args = [];
                if (!isOp(')')) { for (;;) { args.push(isOp(',') || isOp(')') ? { t: 'lit', v: null } : cmp()); if (isOp(',')) { p++; continue; } break; } }
                expect(')');
                return { t: 'fn', f: k.v, args };
            }
            if (k.k === 'op' && k.v === '(') { const e = cmp(); expect(')'); return e; }
            if (k.k === 'op' && k.v === '{') {   // {1,2,3} の配列
                const items = [];
                for (;;) { items.push(cmp()); if (isOp(',')) { p++; continue; } break; }
                expect('}');
                return { t: 'arr', items };
            }
            throw new Unsupported('式の形');
        };
        const postfix = () => { let a = primary(); while (isOp('%')) { p++; a = { t: 'bin', o: '/', a, b: { t: 'lit', v: 100 } }; } return a; };
        const unary = () => { if (isOp('-')) { p++; return { t: 'neg', a: unary() }; } if (isOp('+')) { p++; return unary(); } return postfix(); };
        const pow = bin(unary, ['^']);
        const mul = bin(pow, ['*', '/']);
        const add = bin(mul, ['+', '-']);
        const cat = bin(add, ['&']);
        const cmp = bin(cat, ['=', '<>', '<', '>', '<=', '>=']);
        const e = cmp();
        if (p < tokens.length) throw new Unsupported('式の形');
        return e;
    }

    // ---------- 値 ----------
    const isBlank = v => v === null || v === undefined || v === '';
    function num(v) {
        if (Array.isArray(v)) v = v[0];
        if (typeof v === 'number') return v;
        if (typeof v === 'boolean') return v ? 1 : 0;
        if (isBlank(v)) return 0;
        const n = Number(String(v).replace(/,/g, ''));
        if (!Number.isFinite(n)) throw new Unsupported('数でない値');
        return n;
    }
    const str = v => { if (Array.isArray(v)) v = v[0]; return isBlank(v) ? '' : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : String(v); };
    const bool = v => { if (Array.isArray(v)) v = v[0]; if (typeof v === 'boolean') return v; if (typeof v === 'string' && /^(TRUE|FALSE)$/i.test(v)) return /^TRUE$/i.test(v); return num(v) !== 0; };
    const flat = args => args.flatMap(a => Array.isArray(a) ? a.flat(Infinity) : [a]);
    const nums = args => flat(args).filter(v => typeof v === 'number' || (!isBlank(v) && typeof v !== 'boolean' && Number.isFinite(Number(String(v).replace(/,/g, ''))))).map(num);
    const roundTo = (n, d, mode) => {
        const f = Math.pow(10, d || 0);
        const x = n * f;
        const r = mode === 'down' ? Math.trunc(x) : mode === 'up' ? (x < 0 ? Math.floor(x) : Math.ceil(x)) : Math.sign(x) * Math.round(Math.abs(x) + 1e-9);
        return r / f;
    };
    function compare(a, b) {
        if (Array.isArray(a)) a = a[0];
        if (Array.isArray(b)) b = b[0];
        const an = typeof a === 'number' || (typeof a === 'string' && a !== '' && Number.isFinite(Number(a)));
        const bn = typeof b === 'number' || (typeof b === 'string' && b !== '' && Number.isFinite(Number(b)));
        if (isBlank(a) && typeof b === 'number') a = 0;
        if (isBlank(b) && typeof a === 'number') b = 0;
        if (typeof a === 'number' && typeof b === 'number') return a - b;
        if (an && bn && typeof a !== 'string') return num(a) - num(b);
        const x = str(a).toUpperCase(), y = str(b).toUpperCase();
        return x < y ? -1 : x > y ? 1 : 0;
    }
    function matchCrit(v, crit) {
        const m = String(crit).match(/^(<=|>=|<>|<|>|=)?(.*)$/);
        const op = m[1] || '=', target = m[2];
        const c = compare(v, Number.isFinite(Number(target)) && target !== '' ? Number(target) : target);
        return { '=': c === 0, '<>': c !== 0, '<': c < 0, '>': c > 0, '<=': c <= 0, '>=': c >= 0 }[op];
    }

    const FN = {
        IF: (a, lazy) => bool(lazy(0)) ? lazy(1) : (a.length > 2 ? lazy(2) : false),
        IFS: (a, lazy) => { for (let i = 0; i < a.length; i += 2) if (bool(lazy(i))) return lazy(i + 1); throw new Unsupported('IFS に当てはまらない'); },
        IFERROR: (a, lazy) => { try { return lazy(0); } catch (e) { if (e instanceof Unsupported) throw e; return lazy(1); } },
        SWITCH: (a, lazy) => { const v = lazy(0); for (let i = 1; i + 1 < a.length; i += 2) if (compare(v, lazy(i)) === 0) return lazy(i + 1); return a.length % 2 === 0 ? lazy(a.length - 1) : null; },
        AND: (a, lazy) => a.every((_, i) => flat([lazy(i)]).every(bool)),
        OR: (a, lazy) => a.some((_, i) => flat([lazy(i)]).some(bool)),
        NOT: (a, lazy) => !bool(lazy(0)),
        ROUND: v => roundTo(num(v[0]), num(v[1] ?? 0)),
        ROUNDUP: v => roundTo(num(v[0]), num(v[1] ?? 0), 'up'),
        ROUNDDOWN: v => roundTo(num(v[0]), num(v[1] ?? 0), 'down'),
        TRUNC: v => roundTo(num(v[0]), num(v[1] ?? 0), 'down'),
        INT: v => Math.floor(num(v[0])),
        ABS: v => Math.abs(num(v[0])),
        MOD: v => { const a = num(v[0]), b = num(v[1]); return a - b * Math.floor(a / b); },
        SQRT: v => Math.sqrt(num(v[0])),
        POWER: v => Math.pow(num(v[0]), num(v[1])),
        CEILING: v => { const f = num(v[1] ?? 1); return Math.ceil(num(v[0]) / f) * f; },
        FLOOR: v => { const f = num(v[1] ?? 1); return Math.floor(num(v[0]) / f) * f; },
        MAX: v => { const n = nums(v); return n.length ? Math.max(...n) : 0; },
        MIN: v => { const n = nums(v); return n.length ? Math.min(...n) : 0; },
        SUM: v => nums(v).reduce((t, x) => t + x, 0),
        AVERAGE: v => { const n = nums(v); if (!n.length) throw new Unsupported('平均できない'); return n.reduce((t, x) => t + x, 0) / n.length; },
        COUNT: v => nums(v).length,
        COUNTA: v => flat(v).filter(x => !isBlank(x)).length,
        COUNTIF: v => flat([v[0]]).filter(x => matchCrit(x, v[1])).length,
        SUMIF: v => { const r = flat([v[0]]), s = v[2] !== undefined ? flat([v[2]]) : r; return r.reduce((t, x, i) => t + (matchCrit(x, v[1]) ? num(s[i]) : 0), 0); },
        LARGE: v => { const n = nums([v[0]]).sort((a, b) => b - a); return n[num(v[1]) - 1]; },
        SMALL: v => { const n = nums([v[0]]).sort((a, b) => a - b); return n[num(v[1]) - 1]; },
        ISBLANK: v => isBlank(Array.isArray(v[0]) ? v[0][0] : v[0]),
        ISNUMBER: v => typeof v[0] === 'number',
        LEN: v => str(v[0]).length,
        VALUE: v => num(v[0]),
        TEXT: () => { throw new Unsupported('TEXT'); },
        CONCATENATE: v => flat(v).map(str).join(''),
        CONCAT: v => flat(v).map(str).join(''),
        LEFT: v => str(v[0]).slice(0, v[1] === undefined ? 1 : num(v[1])),
        RIGHT: v => { const s = str(v[0]), n = v[1] === undefined ? 1 : num(v[1]); return n ? s.slice(-n) : ''; },
        MID: v => str(v[0]).substr(num(v[1]) - 1, num(v[2])),
        TRIM: v => str(v[0]).trim().replace(/\s+/g, ' '),
        UPPER: v => str(v[0]).toUpperCase(),
        LOWER: v => str(v[0]).toLowerCase(),
        CHOOSE: v => v[num(v[0])],
        INDEX: v => { const a = v[0]; if (!Array.isArray(a)) return a; const r = num(v[1] ?? 1) || 1, c = num(v[2] ?? 1) || 1; const row = Array.isArray(a[0]) ? a[r - 1] : (a.length === 1 ? a : [a[r - 1]]); return Array.isArray(row) ? row[(Array.isArray(a[0]) ? c : 1) - 1] : row; },
        MATCH: v => {
            const list = flat([v[1]]), type = v[2] === undefined ? 1 : num(v[2]);
            if (type === 0) { const i = list.findIndex(x => compare(x, v[0]) === 0); if (i < 0) throw new Error('#N/A'); return i + 1; }
            let best = -1;
            list.forEach((x, i) => { const c = compare(x, v[0]); if (type > 0 ? c <= 0 : c >= 0) best = i; });
            if (best < 0) throw new Error('#N/A');
            return best + 1;
        },
        VLOOKUP: v => {
            const tbl = v[1], col = num(v[2]), exact = v[3] !== undefined && !bool(v[3]);
            if (!Array.isArray(tbl) || !Array.isArray(tbl[0])) throw new Unsupported('VLOOKUP');
            let hit = -1;
            tbl.forEach((row, i) => { const c = compare(row[0], v[0]); if (exact ? c === 0 && hit < 0 : c <= 0) hit = i; });
            if (hit < 0) throw new Error('#N/A');
            return tbl[hit][col - 1];
        }
    };
    const LAZY = new Set(['IF', 'IFS', 'IFERROR', 'SWITCH', 'AND', 'OR', 'NOT']);

    /**
     * 式を作る。ast を返す（使えない式なら Unsupported を投げる）
     */
    function compile(r1c1) {
        const ast = parse(tokenize(String(r1c1)));
        (function check(n) {
            if (!n) return;
            if (n.t === 'fn' && !FN[n.f]) throw new Unsupported('知らない関数: ' + n.f);
            (n.args || n.items || []).forEach(check);
            if (n.a) check(n.a);
            if (n.b && typeof n.b === 'object') check(n.b);
        })(ast);
        return ast;
    }

    /** R1C1 の参照を、行・列の番号（1から）に。row・col はその式のあるセル */
    function cell(ref, row, col) {
        const m = ref.match(/^(?:R(\[-?\d+\]|\d+)?)?(?:C(\[-?\d+\]|\d+)?)?$/);
        const hasR = /^R/.test(ref), hasC = /C/.test(ref);
        const part = (x, base) => x === undefined ? base : x[0] === '[' ? base + parseInt(x.slice(1), 10) : parseInt(x, 10);
        return { r: hasR ? part(m[1], row) : null, c: hasC ? part(m[2], col) : null };
    }

    /**
     * 計算する。get(r, c) は、その表の r 行 c 列（1から）の値を返す関数
     */
    function evaluate(ast, row, col, get, maxRow, maxCol) {
        const ev = (n) => {
            switch (n.t) {
                case 'lit': return n.v;
                case 'neg': return -num(ev(n.a));
                case 'arr': return n.items.map(ev);
                case 'ref': {
                    const p = cell(n.v, row, col);
                    if (p.r === null || p.c === null) throw new Unsupported('列・行だけの参照');
                    return get(p.r, p.c);
                }
                case 'range': {
                    const a = cell(n.a, row, col), b = cell(n.b, row, col);
                    const r1 = a.r ?? 2, r2 = b.r ?? maxRow, c1 = a.c ?? 1, c2 = b.c ?? maxCol;
                    const out = [];
                    for (let r = Math.min(r1, r2); r <= Math.max(r1, r2); r++) {
                        const line = [];
                        for (let c = Math.min(c1, c2); c <= Math.max(c1, c2); c++) line.push(get(r, c));
                        out.push(line);
                    }
                    return out;
                }
                case 'bin': {
                    const a = ev(n.a), b = ev(n.b);
                    switch (n.o) {
                        case '+': return num(a) + num(b);
                        case '-': return num(a) - num(b);
                        case '*': return num(a) * num(b);
                        case '/': { const d = num(b); if (d === 0) throw new Error('#DIV/0!'); return num(a) / d; }
                        case '^': return Math.pow(num(a), num(b));
                        case '&': return str(a) + str(b);
                        case '=': return compare(a, b) === 0;
                        case '<>': return compare(a, b) !== 0;
                        case '<': return compare(a, b) < 0;
                        case '>': return compare(a, b) > 0;
                        case '<=': return compare(a, b) <= 0;
                        case '>=': return compare(a, b) >= 0;
                    }
                    throw new Unsupported('演算');
                }
                case 'fn': {
                    if (LAZY.has(n.f)) return FN[n.f](n.args, i => ev(n.args[i]));
                    return FN[n.f](n.args.map(ev));
                }
            }
            throw new Unsupported('式の形');
        };
        return ev(ast);
    }

    /** 計算の結果を、スプシの表示と同じ形の文字に */
    function show(v) {
        if (Array.isArray(v)) v = v.flat(Infinity)[0];
        if (v === null || v === undefined) return '';
        if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
        if (typeof v === 'number') {
            if (!Number.isFinite(v)) throw new Error('#NUM!');
            const r = Math.round(v * 1e9) / 1e9;
            return String(r);
        }
        return String(v);
    }

    return { compile, evaluate, show, Unsupported };
})();
