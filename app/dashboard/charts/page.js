"use client";

import AdminSidebar from "@/components/AdminSidebar";
import { useSidebarState } from "@/components/useSidebarState";
import { useSession } from "@/store/useSession";
import {
    ArcElement,
    BarElement,
    CategoryScale,
    Chart as ChartJS,
    Legend,
    LinearScale,
    LineElement,
    PointElement,
    Title,
    Tooltip,
} from "chart.js";
import { format } from "date-fns";
import { X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Bar, Line, Pie } from "react-chartjs-2";
import { useTheme } from "@/components/ThemeProvider";
import { loadAssessments } from "@/lib/assessmentSync";
import { getAssessments } from "@/lib/offlineVault";
import { formatAge } from "@/utils/formatAge";

ChartJS.register(
    CategoryScale,
    LinearScale,
    PointElement,
    LineElement,
    BarElement,
    ArcElement,
    Title,
    Tooltip,
    Legend
);

// Simple plugin to draw value labels on top of bar charts (no extra dependency)
const barLabelsPlugin = {
    id: "barLabels",
    afterDatasetsDraw(chart) {
        const ctx = chart.ctx;
        const opts = chart.config.options.plugins?.barLabels;
        // only draw when explicitly enabled
        if (!opts || opts.enabled !== true) return;
        chart.data.datasets.forEach((dataset, datasetIndex) => {
            const meta = chart.getDatasetMeta(datasetIndex);
            if (!meta || !meta.data) return;
            meta.data.forEach((element, index) => {
                // only draw for bar elements
                if (element && element.tooltipPosition) {
                    const data =
                        dataset.displayLabels && dataset.displayLabels[index] !== undefined
                            ? dataset.displayLabels[index]
                            : dataset.data[index] === null ||
                                dataset.data[index] === undefined
                                ? ""
                                : String(dataset.data[index]);
                    ctx.save();
                    ctx.fillStyle = opts.color || "#111827";
                    ctx.font = opts.font || "600 12px Arial";
                    ctx.textAlign = "center";
                    ctx.textBaseline = "bottom";
                    const x = element.x;
                    const y = element.y;
                    // draw value a few pixels above the bar
                    ctx.fillText(String(data) + (opts.suffix || ""), x, y - 6);
                    ctx.restore();
                }
            });
        });
    },
};

ChartJS.register(barLabelsPlugin);

const getAssessmentDate = (assessment) => {
    for (const value of [assessment.date, assessment.createdAt]) {
        if (!value) continue;
        const date = new Date(value);
        if (!Number.isNaN(date.getTime())) return date;
    }
    return null;
};

export default function ChartsPage() {
    const router = useRouter();
    const { user, fetchUser, logout } = useSession();
    const { theme } = useTheme();
    const [assessments, setAssessments] = useState([]);
    const [loading, setLoading] = useState(true);
    const [syncError, setSyncError] = useState("");
    const [authChecked, setAuthChecked] = useState(false);
    const [sidebarHidden, setSidebarHidden] = useSidebarState();

    // Individual patient tracking filters
    const [nirogId, setNirogId] = useState("");
    const [nirogIdInput, setNirogIdInput] = useState("");
    const [fromDateInput, setFromDateInput] = useState("");
    const [toDateInput, setToDateInput] = useState("");
    const [appliedFromDate, setAppliedFromDate] = useState("");
    const [appliedToDate, setAppliedToDate] = useState("");
    const [nirogError, setNirogError] = useState("");

    useEffect(() => {
        const init = async () => {
            await fetchUser();
            setAuthChecked(true);
        };
        init();
    }, [fetchUser]);

    useEffect(() => {
        if (!authChecked) return;
        if (!user) {
            router.push("/auth/login");
            return;
        }
        if (user.role !== "admin") {
            router.push("/patients/new");
            return;
        }
        const load = async () => {
            setLoading(true);
            setSyncError("");
            try {
                const result = await loadAssessments(user.id);
                setAssessments(result.assessments);
                if (result.syncError) {
                    setSyncError(`Showing saved device data; sync failed: ${result.syncError.message}`);
                }
            } catch (error) {
                setSyncError(error.message);
            } finally {
                setLoading(false);
            }
        };
        load();
    }, [authChecked, user, router]);

    useEffect(() => {
        if (!user?.id) return;
        const handleSyncComplete = () => {
            try {
                setAssessments(getAssessments(user.id));
                setSyncError("");
            } catch (error) {
                setSyncError(error.message);
            }
        };
        window.addEventListener("assessment-sync-complete", handleSyncComplete);
        return () =>
            window.removeEventListener("assessment-sync-complete", handleSyncComplete);
    }, [user?.id]);

    const patientAssessments = useMemo(() => {
        if (!nirogId) return [];
        return assessments
            .filter((assessment) => assessment.nirogId === nirogId)
            .sort(
                (a, b) =>
                    (getAssessmentDate(b)?.getTime() || 0) -
                    (getAssessmentDate(a)?.getTime() || 0)
            );
    }, [nirogId, assessments]);

    const filteredPatientAssessments = useMemo(() => {
        return patientAssessments
            .filter((assessment) => {
                const date = getAssessmentDate(assessment);
                if (!date) return false;
                const dateKey = format(date, "yyyy-MM-dd");
                return (
                    (!appliedFromDate || dateKey >= appliedFromDate) &&
                    (!appliedToDate || dateKey <= appliedToDate)
                );
            })
            .sort(
                (a, b) =>
                    (getAssessmentDate(a)?.getTime() || 0) -
                    (getAssessmentDate(b)?.getTime() || 0)
            );
    }, [patientAssessments, appliedFromDate, appliedToDate]);

    const latestPatientAssessment = patientAssessments[0] || null;
    const patientAge = latestPatientAssessment?.age;
    const hasPatientAge =
        patientAge !== null &&
        patientAge !== undefined &&
        patientAge !== "" &&
        Number.isFinite(Number(patientAge));
    const isChildPatient = hasPatientAge && Number(patientAge) <= 5;

    const nirogNotFoundMessage = nirogId
        ? patientAssessments.length === 0
            ? "No assessments found for this NIROG ID"
            : filteredPatientAssessments.length === 0
                ? "No assessments found in the selected date range"
                : !hasPatientAge
                    ? "Patient age is unavailable, so tracking metrics cannot be selected"
                    : ""
        : "";

    // Chart 1: Individual Patient Growth Tracking
    const patientTrackingChartData = useMemo(() => {
        if (!nirogId || !hasPatientAge || filteredPatientAssessments.length === 0) {
            return null;
        }
        const metrics = isChildPatient
            ? [
                { key: "heightCm", label: "Height (cm)", color: "#059669" },
                { key: "weightKg", label: "Weight (kg)", color: "#2563eb" },
                { key: "muacCm", label: "MUAC (cm)", color: "#f59e0b" },
                {
                    key: "weightForHeightZScore",
                    label: "WHZ (Z-score)",
                    color: "#db2777",
                },
            ]
            : [
                { key: "heightCm", label: "Height (cm)", color: "#059669" },
                { key: "weightKg", label: "Weight (kg)", color: "#2563eb" },
                { key: "bmi", label: "BMI (kg/m2)", color: "#f59e0b" },
                { key: "bmiZScore", label: "BAZ (Z-score)", color: "#db2777" },
            ];
        return {
            labels: filteredPatientAssessments.map((assessment) =>
                format(getAssessmentDate(assessment), "dd MMM yyyy")
            ),
            datasets: metrics.map((metric, index) => ({
                    label: metric.label,
                    data: filteredPatientAssessments.map((assessment) => {
                        const value = assessment[metric.key];
                        return value === null ||
                            value === undefined ||
                            value === "" ||
                            !Number.isFinite(Number(value))
                            ? null
                            : Number(value);
                    }),
                    yAxisID: `metric${index}`,
                    borderColor: metric.color,
                    backgroundColor: `${metric.color}22`,
                    tension: 0.3,
                    fill: false,
                    pointRadius: 5,
                    pointBackgroundColor: metric.color,
                    pointBorderColor: "#fff",
                    pointBorderWidth: 2,
                })),
        };
    }, [
        nirogId,
        hasPatientAge,
        isChildPatient,
        filteredPatientAssessments,
    ]);

    const patientTrackingChartOptions = useMemo(() => {
        const textColor = theme === "dark" ? "#cbd5e1" : "#334155";
        const gridColor =
            theme === "dark" ? "rgba(148, 163, 184, 0.2)" : "rgba(0, 0, 0, 0.05)";
        const metrics = isChildPatient
            ? [
                { label: "Height (cm)", color: "#059669" },
                { label: "Weight (kg)", color: "#2563eb" },
                { label: "MUAC (cm)", color: "#f59e0b" },
                { label: "WHZ (Z-score)", color: "#db2777" },
            ]
            : [
                { label: "Height (cm)", color: "#059669" },
                { label: "Weight (kg)", color: "#2563eb" },
                { label: "BMI (kg/m2)", color: "#f59e0b" },
                { label: "BAZ (Z-score)", color: "#db2777" },
            ];
        const scales = metrics.reduce((result, metric, index) => {
            result[`metric${index}`] = {
                type: "linear",
                position: index % 2 === 0 ? "left" : "right",
                display: true,
                grid: {
                    drawOnChartArea: index === 0,
                    color: gridColor,
                },
                ticks: { color: metric.color },
                title: {
                    display: true,
                    text: metric.label,
                    color: metric.color,
                },
            };
            return result;
        }, {});
        scales.x = {
            grid: { display: false },
            ticks: { color: textColor },
        };
        return {
            responsive: true,
            maintainAspectRatio: true,
            color: textColor,
            scales,
            plugins: {
                legend: {
                    position: "top",
                    labels: {
                        color: textColor,
                        font: { size: 12 },
                        padding: 15,
                    },
                    onClick: (event, legendItem, legend) => {
                        const index = legendItem.datasetIndex;
                        const chart = legend.chart;
                        chart.setDatasetVisibility(
                            index,
                            !chart.isDatasetVisible(index)
                        );
                        chart.update();
                    },
                },
                tooltip: {
                    callbacks: {
                        label: (context) =>
                            `${context.dataset.label}: ${context.parsed.y}`,
                    },
                },
            },
        };
    }, [isChildPatient, theme]);

    // Chart 2: School Attendance (attending vs not_attending) as percentage
    const chartOptions = useMemo(
        () => {
            const textColor = theme === "dark" ? "#cbd5e1" : "#334155";
            const gridColor =
                theme === "dark" ? "rgba(148, 163, 184, 0.2)" : "rgba(0, 0, 0, 0.05)";
            return {
                responsive: true,
                maintainAspectRatio: true,
                color: textColor,
                plugins: {
                    legend: {
                        position: "top",
                        labels: {
                            color: textColor,
                            font: { size: 12 },
                            padding: 15,
                        },
                    },
                    title: {
                        display: true,
                        color: textColor,
                        font: { size: 14, weight: "bold" },
                        padding: 20,
                    },
                    barLabels: {
                        color: textColor,
                        font: "600 12px Arial",
                        suffix: "",
                    },
                },
                scales: {
                    y: {
                        beginAtZero: true,
                        grid: {
                            color: gridColor,
                        },
                        ticks: { color: textColor },
                    },
                    x: {
                        grid: {
                            display: false,
                        },
                        ticks: { color: textColor },
                    },
                },
            };
        },
        [theme]
    );

    const schoolChartData = useMemo(() => {
        const attendingCount = assessments.filter(
            (a) => a.schoolStatus === "attending"
        ).length;
        const notAttendingCount = assessments.filter(
            (a) => a.schoolStatus === "not_attending"
        ).length;
        const total = attendingCount + notAttendingCount;
        // percentages (1 decimal)
        const attendingPct =
            total > 0 ? +((attendingCount / total) * 100).toFixed(1) : 0;
        const notAttendingPct =
            total > 0 ? +((notAttendingCount / total) * 100).toFixed(1) : 0;
        const displayLabels = [
            `${attendingCount} (${attendingPct}%)`,
            `${notAttendingCount} (${notAttendingPct}%)`,
        ];
        return {
            labels: ["Attending", "Not attending"],
            datasets: [
                {
                    label: "Count",
                    data: [attendingCount, notAttendingCount],
                    backgroundColor: ["rgba(34,197,94,0.8)", "rgba(239,68,68,0.8)"],
                    borderColor: ["#22c55e", "#ef4444"],
                    borderWidth: 2,
                    displayLabels,
                },
            ],
        };
    }, [assessments]);

    const schoolChartOptions = useMemo(() => {
        return {
            ...chartOptions,
            scales: {
                ...chartOptions.scales,
                y: {
                    ...chartOptions.scales.y,
                    beginAtZero: true,
                    max: 100,
                    ticks: {
                        callback: function (value) {
                            return value + "%";
                        },
                    },
                },
            },
            plugins: {
                ...chartOptions.plugins,
                barLabels: {
                    ...(chartOptions.plugins?.barLabels || {}),
                    suffix: "",
                },
                tooltip: {
                    callbacks: {
                        label: function (context) {
                            const value = context.parsed.y;
                            // compute percentage from dataset
                            const dataset = context.dataset;
                            const total = dataset.data.reduce(
                                (s, x) => s + (Number(x) || 0),
                                0
                            );
                            const pct =
                                total > 0 ? ((Number(value) / total) * 100).toFixed(1) : 0;
                            return `${value} (${pct}%)`;
                        },
                    },
                },
            },
        };
    }, [chartOptions]);

    // Chart 3: Mental Health Risk Distribution
    const mentalHealthChartData = useMemo(() => {
        const riskCount = {
            low: assessments.filter((a) => a.mentalRisk === "low").length,
            moderate: assessments.filter((a) => a.mentalRisk === "moderate").length,
            high: assessments.filter((a) => a.mentalRisk === "high").length,
        };
        return {
            labels: ["Low Risk", "Moderate Risk", "High Risk"],
            datasets: [
                {
                    label: "Number of Patients",
                    data: [riskCount.low, riskCount.moderate, riskCount.high],
                    backgroundColor: [
                        "rgba(34, 197, 94, 0.8)",
                        "rgba(251, 146, 60, 0.8)",
                        "rgba(239, 68, 68, 0.8)",
                    ],
                    borderColor: ["#22c55e", "#fb923c", "#ef4444"],
                    borderWidth: 2,
                },
            ],
        };
    }, [assessments]);

    // Chart 4: Daily Patient Assessments
    const dailyPatientChartData = useMemo(() => {
        const dailyCount = {};
        assessments.forEach((a) => {
            const date = format(new Date(a.createdAt), "dd MMM yyyy");
            dailyCount[date] = (dailyCount[date] || 0) + 1;
        });
        const sortedDates = Object.entries(dailyCount).sort(
            (a, b) => new Date(a[0]) - new Date(b[0])
        );
        return {
            labels: sortedDates.map((d) => d[0]),
            datasets: [
                {
                    label: "Assessments per Day",
                    data: sortedDates.map((d) => d[1]),
                    backgroundColor: "rgba(16, 185, 129, 0.8)",
                    borderColor: "#10b981",
                    borderWidth: 2,
                },
            ],
        };
    }, [assessments]);

    const handleSearchNirogId = () => {
        if (!nirogIdInput.trim()) {
            setNirogError("Please enter a NIROG ID");
            return;
        }
        if (fromDateInput && toDateInput && fromDateInput > toDateInput) {
            setNirogError("From date must be on or before To date");
            return;
        }
        setNirogError("");
        setNirogId(nirogIdInput.trim());
        setAppliedFromDate(fromDateInput);
        setAppliedToDate(toDateInput);
    };

    const handleClearNirogId = () => {
        setNirogId("");
        setNirogIdInput("");
        setFromDateInput("");
        setToDateInput("");
        setAppliedFromDate("");
        setAppliedToDate("");
        setNirogError("");
    };

    return (
        <main className="min-h-screen">
            <AdminSidebar
                hidden={sidebarHidden}
                onToggle={() => setSidebarHidden((hidden) => !hidden)}
                isAdmin={user?.role === "admin"}
                onLogout={async () => {
                    await logout();
                    router.push("/auth/login");
                }}
            />

            {loading ? (
                <div className="flex items-center justify-center min-h-screen bg-slate-50 dark:bg-slate-950">
                    <div className="text-center">
                        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-emerald-600 mx-auto mb-4"></div>
                        <p className="text-slate-600">Loading charts...</p>
                    </div>
                </div>
            ) : (<div
                className={`transition-[margin] duration-200 ${sidebarHidden ? "lg:ml-0" : "lg:ml-64"}`}
            >
                <div className="mx-auto max-w-7xl space-y-6 px-4 py-10">
                    <div className="space-y-6">
                        {syncError && (
                            <p role="alert" className="rounded-xl bg-amber-100 px-4 py-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100">
                                {syncError}
                            </p>
                        )}
                        {/* Header */}
                        <header className="glass rounded-3xl px-4 py-3">
                            <div className="flex items-center justify-between">
                                <div className="flex items-center gap-3">
                                    <div>
                                        <p className="text-[11px] font-semibold uppercase tracking-[0.25em] text-emerald-600">
                                            Analytics Dashboard
                                        </p>
                                        <h1 className="text-2xl font-semibold text-slate-900 dark:text-slate-100">
                                            Assessment Reports
                                        </h1>
                                        <p className="text-xs text-slate-600 dark:text-slate-300">
                                            View comprehensive charts and metrics
                                        </p>
                                    </div>
                                </div>
                            </div>
                        </header>

                        {/* Summary Stats */}
                        <div className="grid gap-4 md:grid-cols-4 mt-6">
                            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900">
                                <p className="text-sm text-slate-600 mb-1 dark:text-slate-300">Total Assessments</p>
                                <p className="text-3xl font-bold text-slate-900 dark:text-slate-100">
                                    {assessments.length}
                                </p>
                            </div>
                            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900">
                                <p className="text-sm text-slate-600 mb-1 dark:text-slate-300">Total Patients</p>
                                <p className="text-3xl font-bold text-slate-900 dark:text-slate-100">
                                    {new Set(assessments.map((a) => a.nirogId)).size}
                                </p>
                            </div>
                            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900">
                                <p className="text-sm text-slate-600 mb-1 dark:text-slate-300">Average Age</p>
                                <p className="text-3xl font-bold text-slate-900 dark:text-slate-100">
                                    {assessments.length > 0
                                        ? formatAge(
                                            assessments.reduce(
                                                (sum, assessment) =>
                                                    sum + (Number(assessment.age) || 0),
                                                0
                                            ) / assessments.length
                                        )
                                        : "N/A"}
                                </p>
                            </div>
                            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900">
                                <p className="text-sm text-slate-600 mb-1 dark:text-slate-300">Unique Camps</p>
                                <p className="text-3xl font-bold text-slate-900 dark:text-slate-100">
                                    {new Set(assessments.map((a) => a.campName)).size}
                                </p>
                            </div>
                        </div>

                        {/* Chart 1: Individual Patient Tracking */}
                        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm mb-6 dark:border-slate-700 dark:bg-slate-900">
                            <h2 className="text-xl font-bold text-slate-900 mb-4 dark:text-slate-100">
                                Individual Patient Growth Tracking
                            </h2>
                            <div className="grid gap-3 mb-6 md:grid-cols-[2fr_1fr_1fr_auto_auto]">
                                <label className="text-sm font-medium text-slate-700 dark:text-slate-300">
                                    Patient / NIROG ID
                                    <input
                                        type="text"
                                        placeholder="Enter NIROG ID"
                                        value={nirogIdInput}
                                        onChange={(e) => setNirogIdInput(e.target.value)}
                                        onKeyDown={(e) => e.key === "Enter" && handleSearchNirogId()}
                                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm text-slate-900 focus:border-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:ring-emerald-900/40"
                                    />
                                </label>
                                <label className="text-sm font-medium text-slate-700 dark:text-slate-300">
                                    From date
                                    <input
                                        type="date"
                                        value={fromDateInput}
                                        onChange={(e) => setFromDateInput(e.target.value)}
                                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:ring-emerald-900/40"
                                    />
                                </label>
                                <label className="text-sm font-medium text-slate-700 dark:text-slate-300">
                                    To date
                                    <input
                                        type="date"
                                        value={toDateInput}
                                        onChange={(e) => setToDateInput(e.target.value)}
                                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:ring-emerald-900/40"
                                    />
                                </label>
                                <button
                                    onClick={handleSearchNirogId}
                                    className="self-end rounded-lg bg-emerald-600 px-6 py-2 text-sm font-semibold text-white hover:bg-emerald-700 transition"
                                >
                                    Search
                                </button>
                                {nirogId && (
                                    <button
                                        onClick={handleClearNirogId}
                                        aria-label="Clear patient and date filters"
                                        className="self-end rounded-lg bg-slate-100 p-2 hover:bg-slate-200 transition dark:bg-slate-800 dark:hover:bg-slate-700"
                                    >
                                        <X size={20} className="text-slate-600 dark:text-slate-300" />
                                    </button>
                                )}
                            </div>
                            {(nirogError || nirogNotFoundMessage) && (
                                <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 mb-4 dark:border-red-900 dark:bg-red-950/50 dark:text-red-200">
                                    {nirogError || nirogNotFoundMessage}
                                </div>
                            )}
                            {patientTrackingChartData && filteredPatientAssessments.length > 0 && (
                                <div>
                                    <div className="mb-4 p-4 bg-emerald-50 rounded-lg border border-emerald-200 dark:border-emerald-800 dark:bg-emerald-950/40">
                                        <p className="text-sm text-emerald-900 dark:text-emerald-200">
                                            <span className="font-semibold">Patient:</span>{" "}
                                            {latestPatientAssessment?.patientName} |
                                            <span className="font-semibold ml-3">NIROG ID:</span>{" "}
                                            {nirogId} |
                                            <span className="font-semibold ml-3">Age:</span>{" "}
                                            {formatAge(patientAge)} |
                                            <span className="font-semibold ml-3">Metrics:</span>{" "}
                                            {isChildPatient ? "Child (5 years or younger)" : "Over 5 years"} |
                                            <span className="font-semibold ml-3">Gender:</span>{" "}
                                            {latestPatientAssessment?.gender} |
                                            <span className="font-semibold ml-3">Total Visits:</span>{" "}
                                            {filteredPatientAssessments.length}
                                        </p>
                                    </div>
                                    <p className="mb-2 text-xs text-slate-500 dark:text-slate-400">
                                        Click a metric in the legend to show or hide its line.
                                    </p>
                                    <div style={{ height: "380px", position: "relative" }}>
                                        <Line
                                            data={patientTrackingChartData}
                                            options={patientTrackingChartOptions}
                                        />
                                    </div>
                                </div>
                            )}
                            {!nirogId && !nirogError && (
                                <div className="flex items-center justify-center py-20 text-slate-500 dark:text-slate-400">
                                    <p>Enter a NIROG ID above to view patient MUAC tracking</p>
                                </div>
                            )}
                        </div>

                        {/* Charts Grid */}
                        <div className="grid gap-6 md:grid-cols-2">
                            {/* Chart 2: School Attendance */}
                            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-700 dark:bg-slate-900">
                                <h2 className="text-xl font-bold text-slate-900 mb-4 dark:text-slate-100">
                                    School Attendance
                                </h2>
                                <div style={{ height: "350px", position: "relative" }}>
                                    <Bar data={schoolChartData} options={schoolChartOptions} />
                                </div>
                            </div>

                            {/* Chart 3: Mental Health Risk */}
                            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-700 dark:bg-slate-900">
                                <h2 className="text-xl font-bold text-slate-900 mb-4 dark:text-slate-100">
                                    Mental Health Risk Distribution
                                </h2>
                                <div style={{ height: "350px", position: "relative" }}>
                                    <Pie
                                        data={mentalHealthChartData}
                                        options={{
                                            responsive: true,
                                            maintainAspectRatio: true,
                                            plugins: {
                                                legend: {
                                                    position: "bottom",
                                                    color: theme === "dark" ? "#cbd5e1" : "#334155",
                                                    labels: {
                                                        color: theme === "dark" ? "#cbd5e1" : "#334155",
                                                        font: { size: 12 },
                                                        padding: 15,
                                                    },
                                                },
                                            },
                                        }}
                                    />
                                </div>
                            </div>
                        </div>

                        {/* Chart 4: Daily Patient Assessments */}
                        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm mt-6 dark:border-slate-700 dark:bg-slate-900">
                            <h2 className="text-xl font-bold text-slate-900 mb-4 dark:text-slate-100">
                                Daily Patient Assessments
                            </h2>
                            <div style={{ height: "300px", position: "relative" }}>
                                <Bar data={dailyPatientChartData} options={chartOptions} />
                            </div>
                        </div>
                    </div>
                </div>
            </div>)}


        </main>
    );
}
