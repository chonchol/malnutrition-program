export function formatAge(age) {
  if (
    age === null ||
    age === undefined ||
    age === "" ||
    !Number.isFinite(Number(age)) ||
    Number(age) < 0
  ) {
    return "N/A";
  }

  const totalMonths = Math.round(Number(age) * 12);
  const years = Math.floor(totalMonths / 12);
  const months = totalMonths % 12;

  if (years === 0) return `${months} ${months === 1 ? "month" : "months"}`;
  if (months === 0) return `${years} ${years === 1 ? "year" : "years"}`;

  return `${years} ${years === 1 ? "year" : "years"} ${months} ${
    months === 1 ? "month" : "months"
  }`;
}
