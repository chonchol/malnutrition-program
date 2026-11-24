import whoLms from "@/data/who-bmi-lms.json";
import whoWeightForHeightLms from "@/data/who-wfh-wfl-lms.json";

function getLmsZScore(value, lms) {
    if (!Number.isFinite(value) || value <= 0 || !lms) return null;

    const { L, M, S } = lms;
    if (!Number.isFinite(L) || !Number.isFinite(M) || !Number.isFinite(S) || M <= 0 || S <= 0) {
        return null;
    }

    const z = L === 0
        ? Math.log(value / M) / S
        : (Math.pow(value / M, L) - 1) / (L * S);

    if (!Number.isFinite(z)) return null;
    if (z < -3 || z > 3) {
        const valueAtZ = (targetZ) => {
            if (L === 0) return M * Math.exp(S * targetZ);
            const base = 1 + L * S * targetZ;
            return base > 0 ? M * Math.pow(base, 1 / L) : null;
        };
        const boundaryZ = z < -3 ? -3 : 3;
        const adjacentZ = z < -3 ? -2 : 2;
        const boundaryValue = valueAtZ(boundaryZ);
        const adjacentValue = valueAtZ(adjacentZ);
        if (!Number.isFinite(boundaryValue) || !Number.isFinite(adjacentValue)) return null;
        const denominator = z < -3
            ? adjacentValue - boundaryValue
            : boundaryValue - adjacentValue;
        return boundaryZ + (value - boundaryValue) / denominator;
    }
    return z;
}

function interpolateReference(rows, measurementCm) {
    if (!Array.isArray(rows) || !Number.isFinite(measurementCm)) return null;

    const first = rows[0];
    const last = rows[rows.length - 1];
    if (measurementCm < first.cm || measurementCm > last.cm) return null;

    const position = (measurementCm - first.cm) / 0.5;
    const lowerIndex = Math.floor(position + 1e-8);
    const fraction = position - lowerIndex;
    const lower = rows[lowerIndex];
    const upper = rows[lowerIndex + 1];

    if (!upper || Math.abs(fraction) < 1e-8) return lower;

    const interpolated = { cm: measurementCm };
    for (const key of ["L", "M", "S"]) {
        interpolated[key] = lower[key] + (upper[key] - lower[key]) * fraction;
    }
    return interpolated;
}

export function calculateBMI(weightKg, heightCm) {
    if (!Number.isFinite(Number(weightKg)) || !Number.isFinite(Number(heightCm)) || Number(weightKg) <= 0 || Number(heightCm) <= 0) return null;
    const h = heightCm / 100;
    return +(weightKg / (h * h)).toFixed(2);
}

export function calculateBMIZScore({ bmi, ageMonths, gender }) {
    const sex = String(gender || "").toLowerCase();
    const lms = whoLms[sex]?.[ageMonths];
    if (!lms) return null;

    const zScore = getLmsZScore(Number(bmi), lms);
    return zScore === null ? null : +zScore.toFixed(2);
}

export function calculateWHZScore({ weightKg, heightCm, ageMonths, gender }) {
    if (!Number.isInteger(ageMonths) || ageMonths < 0 || ageMonths > 60) return null;

    const sex = String(gender || "").toLowerCase();
    const chart = ageMonths < 24 ? "length" : "height";
    const rows = whoWeightForHeightLms[sex]?.[chart];
    const lms = interpolateReference(rows, Number(heightCm));
    return getLmsZScore(Number(weightKg), lms);
}

export function getAcuteMalnutritionStatus({ whzScore, muacCm, bilateralOedema, ageMonths }) {
    if (!Number.isInteger(ageMonths) || ageMonths < 0 || ageMonths > 60) return null;

    const muacApplies = ageMonths >= 6 && ageMonths <= 59;
    const muac = Number(muacCm);
    const hasMuac = muacCm !== "" && muacCm !== null && Number.isFinite(muac) && muac > 0;
    const hasWhz = Number.isFinite(whzScore);

    if (bilateralOedema === true || (hasWhz && whzScore < -3) ||
        (muacApplies && hasMuac && muac < 11.5)) {
        return "SAM";
    }

    if (!hasWhz || typeof bilateralOedema !== "boolean" || (muacApplies && !hasMuac)) {
        return "Insufficient data";
    }

    if (whzScore < -2 || (muacApplies && muac >= 11.5 && muac < 12.5)) {
        return "MAM";
    }
    return "No acute malnutrition";
}

export function getPregnancyMuacStatus({ isPregnant, muacCm }) {
    if (isPregnant !== true) return null;

    const muac = Number(muacCm);
    if (muacCm === "" || muacCm === null || !Number.isFinite(muac) || muac <= 0) {
        return "Insufficient data";
    }
    return muac < 23 ? "Acute malnutrition" : "No acute malnutrition";
}

export function getAnemiaStatus({ hemoglobinGPerDl, ageMonths, gender }) {
    if (String(gender || "").toLowerCase() !== "female" ||
        !Number.isInteger(ageMonths) || ageMonths < 120) {
        return null;
    }

    const hemoglobin = Number(hemoglobinGPerDl);
    if (hemoglobinGPerDl === "" || hemoglobinGPerDl === null ||
        !Number.isFinite(hemoglobin) || hemoglobin <= 0) {
        return "Not assessed";
    }
    if (ageMonths > 228) return "Not classified";

    const cutoff = ageMonths < 144 ? 11.5 : 12;
    return hemoglobin < cutoff ? "Anemia" : "No anemia";
}

export function getBMICategory(z) {
    if (z === null) return "Unknown";
    if (z < -3) return "Severe Thinness";
    if (z < -2) return "Thinness";
    if (z <= 1) return "Normal";
    if (z <= 2) return "Overweight";
    return "Obese";
}