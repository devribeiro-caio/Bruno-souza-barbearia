'use strict';
/** Utilitarios de data/hora para a agenda. Tudo no fuso local do servidor. */

const WEEKDAY_LABELS = ['Domingo', 'Segunda-feira', 'Terca-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sabado'];
const MONTH_LABELS = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

const pad = (n) => String(n).padStart(2, '0');

/** 'YYYY-MM-DD' para uma Date local. */
function toDateStr(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** 'YYYY-MM-DD HH:MM:SS' para uma Date local (formato do MySQL DATETIME). */
function toDateTimeStr(d) {
  return `${toDateStr(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/** 'YYYY-MM-DD' a partir de 'YYYY-MM-DD' ou 'YYYY-MM-DDTHH:MM'. */
function normalizeDate(input) {
  if (!input) return null;
  const s = String(input).trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  return `${m[1]}-${m[2]}-${m[3]}`;
}

/** Converte 'YYYY-MM-DD HH:MM(:SS)' em Date local. */
function parseDateTime(s) {
  if (s instanceof Date) return s;
  const str = String(s).replace('T', ' ').slice(0, 19);
  const m = str.match(/^(\d{4})-(\d{2})-(\d{2})[ ](\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return null;
  return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0), 0);
}

/** 'HH:MM' -> minutos desde a meia-noite. */
function timeToMin(hhmm) {
  const m = String(hhmm).match(/^(\d{1,2}):(\d{2})/);
  if (!m) return null;
  return +m[1] * 60 + +m[2];
}

/** minutos desde a meia-noite -> 'HH:MM'. */
function minToTime(min) {
  const v = Math.max(0, Math.round(min));
  return `${pad(Math.floor(v / 60) % 24)}:${pad(v % 60)}`;
}

/** Date -> minutos desde a meia-noite local. */
function dateToMin(d) {
  return d.getHours() * 60 + d.getMinutes();
}

function addDays(dateStr, days) {
  const [y, m, d] = normalizeDate(dateStr).split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return toDateStr(dt);
}

/** weekday 0..6 (domingo=0) de um 'YYYY-MM-DD'. */
function weekdayOf(dateStr) {
  const [y, m, d] = normalizeDate(dateStr).split('-').map(Number);
  return new Date(y, m - 1, d).getDay();
}

function todayStr() {
  return toDateStr(new Date());
}

/** Diferenca em minutos entre dois instantes. */
function diffMin(a, b) {
  return Math.round((b.getTime() - a.getTime()) / 60000);
}

function overlaps(startA, endA, startB, endB) {
  return startA.getTime() < endB.getTime() && startB.getTime() < endA.getTime();
}

/** Extenso por extenso de um dia no formato 'segunda-feira, 17 de novembro'. */
function humanDate(dateStr) {
  const [y, m, d] = normalizeDate(dateStr).split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return `${WEEKDAY_LABELS[dt.getDay()].toLowerCase()}, ${d} de ${MONTH_LABELS[m - 1]}`;
}

/**
 * Formata centavos como BRL sem depender de Intl (consistente no servidor).
 * 4500 -> '45,00' | 123456 -> '1.234,56'
 */
function centsToBRL(cents) {
  const v = Math.abs(Math.round(Number(cents) || 0));
  const reais = Math.floor(v / 100);
  const resto = pad(v % 100);
  const comPonto = String(reais).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${Number(cents) < 0 ? '-' : ''}${comPonto},${resto}`;
}

module.exports = {
  WEEKDAY_LABELS, MONTH_LABELS, pad, toDateStr, toDateTimeStr, normalizeDate, parseDateTime,
  timeToMin, minToTime, dateToMin, addDays, weekdayOf, todayStr, diffMin, overlaps,
  humanDate, centsToBRL,
};
