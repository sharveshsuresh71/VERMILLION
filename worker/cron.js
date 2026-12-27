// Minimal cron matcher for "min hour * * dow" (each field is * or a number).
export function cronDue(expr, d) {
  const [min, hour, , , dow] = expr.split(" ");
  const f = (v, n) => v === "*" || Number(v) === n;
  return f(min, d.getMinutes()) && f(hour, d.getHours()) && (dow === "*" || Number(dow) === d.getDay());
}
