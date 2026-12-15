"use client";

import Input from "@/components/Input";
import PlanRow from "@/components/PlanRow";
import RadioPill from "@/components/RadioPill";
import StepHeader from "@/components/StepHeader";
import camps from "@/data/camps.json";
import { syncAssessments } from "@/lib/assessmentSync";
import {
  calculateBMI,
  calculateBMIZScore,
  calculateWHZScore,
  getAcuteMalnutritionStatus,
  getAnemiaStatus,
  getBMICategory,
  getPregnancyMuacStatus,
} from "@/lib/baz";
import {
  clearAssessmentDraft,
  completeAssessmentSync,
  createAssessmentClientId,
  getAssessmentByNirogId,
  getAssessmentDraft,
  getQueuedAssessments,
  queueAssessment,
  saveAssessmentDraft,
} from "@/lib/offlineQueue";
import { mentalHealthQuestions, responseOptions } from "@/lib/questions";
import { useSession } from "@/store/useSession";
import { getTodayDate } from "@/utils/getTodayDate";
import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

const nutritionalSupplements = [
  "Plumpy'Nut",
  "Plumpy'Sup",
  "Plumpy'Mum",
  "Plumpy'Doz",
  "Enov Nutributter+",
  "Cerelac (Rice and Milk)",
  "Cerelac (5 fruits, Multigrain & Milk)",
  "Junior Horlicks",
  "Peanut Butter",
  "Peanut Bar",
  "Others"
];

const getAgeInMonths = (years, months) => {
  if (years === "" || months === "") return null;

  const parsedYears = Number(years);
  const parsedMonths = Number(months);
  if (
    !Number.isInteger(parsedYears) ||
    parsedYears < 0 ||
    !Number.isInteger(parsedMonths) ||
    parsedMonths < 0 ||
    parsedMonths > 11
  ) {
    return null;
  }

  return parsedYears * 12 + parsedMonths;
};

const getAgePartsFromStoredAge = (age) => {
  if (
    age === "" ||
    age === null ||
    age === undefined ||
    !Number.isFinite(Number(age)) ||
    Number(age) < 0
  ) {
    return { ageYears: "", ageMonthsInput: "" };
  }

  const totalMonths = Math.round(Number(age) * 12);
  return {
    ageYears: String(Math.floor(totalMonths / 12)),
    ageMonthsInput: String(totalMonths % 12),
  };
};

const getStoredAgeFromMonths = (totalMonths) => String(totalMonths / 12);

export default function NewPatientPage() {
  const router = useRouter();
  const { user, fetchUser, logout, loading: authLoading } = useSession();
  const [authChecked, setAuthChecked] = useState(false);
  const [draftCandidate, setDraftCandidate] = useState(null);
  const [draftOwnerReady, setDraftOwnerReady] = useState(null);
  const [draftStatus, setDraftStatus] = useState("");
  const [draftActionBusy, setDraftActionBusy] = useState(false);
  const draftWriteQueue = useRef(Promise.resolve());
  const draftGeneration = useRef(0);
  const skipPatientLookup = useRef(false);
  const currentNirogLookupId = useRef("");

  const resetForm = () => {
    currentNirogLookupId.current = "";
    setForm({
      date: getTodayDate(),
      surveyType: "new",
      surveyStatus: "",
      nirogId: "",
      campName: "",
      patientName: "",
      age: "",
      ageYears: "",
      ageMonthsInput: "",
      gender: "",
      address: "",
      schoolStatus: "",
      schoolNotAttendingReason: "",
      campStayYears: "",
      livesWithParents: "",
      familySize: "",
      heightCm: "",
      weightKg: "",
      muacCm: "",
      bilateralOedema: "",
      isPregnant: "",
      hemoglobinGPerDl: "",
      // bmi: "",
      nutritionalSupplements: [],
    });
    setResponses({});
    setErrors({});
    setStep(0);
    setReferralOrg("");
    setNirogSearchError("");
    setIsDataFromPrevious(false);
    setNirogSearchLoading(false);
  };

  const [form, setForm] = useState({
    date: getTodayDate(),
    surveyType: "new",
    surveyStatus: "",
    nirogId: "",
    campName: "",
    patientName: "",
    age: "",
    ageYears: "",
    ageMonthsInput: "",
    gender: "",
    address: "",
    schoolStatus: "",
    schoolNotAttendingReason: "",
    campStayYears: "",
    livesWithParents: "",
    familySize: "",
    heightCm: "",
    weightKg: "",
    muacCm: "",
    bilateralOedema: "",
    isPregnant: "",
    hemoglobinGPerDl: "",
    // bmi: "",
    nutritionalSupplements: [],
  });
  const [responses, setResponses] = useState({});
  const [status, setStatus] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [queuedCount, setQueuedCount] = useState(0);
  const [step, setStep] = useState(0);
  const [referralOrg, setReferralOrg] = useState("");
  const [isOnline, setIsOnline] = useState(true);
  const [errors, setErrors] = useState({});
  const [nirogSearchLoading, setNirogSearchLoading] = useState(false);
  const [nirogSearchError, setNirogSearchError] = useState("");
  const [isDataFromPrevious, setIsDataFromPrevious] = useState(false);
  const draftOwnerId = String(user?.id || user?._id || "");

  const queueDraftWrite = useCallback((operation) => {
    const nextWrite = draftWriteQueue.current
      .catch(() => undefined)
      .then(operation);
    draftWriteQueue.current = nextWrite;
    return nextWrite;
  }, []);

  const mentalPayload = useMemo(
    () =>
      mentalHealthQuestions.map((q) => ({
        key: q.key,
        question: q.en,
        response: responses[q.key] || "",
      })),
    [responses]
  );

  const totalScore = useMemo(
    () =>
      mentalHealthQuestions.reduce((sum, q) => {
        const resp = responses[q.key];
        let value = 0;

        // Handle questions with custom options
        if (q.customOptions) {
          const selectedOption = q.customOptions.find(
            (opt) => opt.label === resp
          );
          value = selectedOption ? selectedOption.value : 0;
        } else {
          // Handle standard questions with Never/Sometimes/Often/Always
          value =
            resp === "Never"
              ? 0
              : resp === "Sometimes"
                ? 1
                : resp === "Often"
                  ? 2
                  : resp === "Always"
                    ? 6
                    : 0;
        }
        return sum + value;
      }, 0),
    [responses]
  );

  const riskStatus = useMemo(() => {
    if (totalScore >= 25) return "high";
    if (totalScore >= 10) return "moderate";
    return "low";
  }, [totalScore]);

  const validateStep = (currentStep) => {
    const newErrors = {};

    if (currentStep === 0) {
      if (!form.date) newErrors.date = "Date is required";
      if (!form.surveyType) newErrors.surveyType = "Patient type is required";
      if (form.surveyType === "followup" && !form.surveyStatus)
        newErrors.surveyStatus = "Follow up type is required";
      if (!form.nirogId) newErrors.nirogId = "NIROG ID is required";
    } else if (currentStep === 1) {
      if (!form.campName) newErrors.campName = "Camp name is required";
      if (!form.patientName) newErrors.patientName = "Patient name is required";
      if (form.ageYears === "" || form.ageMonthsInput === "") {
        newErrors.age = "Enter the patient's age in years and months";
      } else if (!Number.isInteger(Number(form.ageYears)) || Number(form.ageYears) < 0) {
        newErrors.age = "Years must be a whole number 0 or greater";
      } else if (
        !Number.isInteger(Number(form.ageMonthsInput)) ||
        Number(form.ageMonthsInput) < 0 ||
        Number(form.ageMonthsInput) > 11
      ) {
        newErrors.age = "Months must be a whole number from 0 to 11";
      }
      if (!form.gender) newErrors.gender = "Gender is required";
      if (!form.address) newErrors.address = "Address is required";
    } else if (currentStep === 2) {
      if (!form.schoolStatus)
        newErrors.schoolStatus = "School status is required";
      if (
        form.schoolStatus === "not_attending" &&
        !form.schoolNotAttendingReason
      )
        newErrors.schoolNotAttendingReason =
          "Please select the main reason the child is not attending school";
      if (!form.campStayYears)
        newErrors.campStayYears = "Duration of stay is required";
      if (!form.livesWithParents)
        newErrors.livesWithParents = "Family status is required";
      if (!form.familySize) newErrors.familySize = "Family size is required";
    } else if (currentStep === 3) {
      if (!form.heightCm) newErrors.heightCm = "Height is required";
      else if (Number(form.heightCm) <= 0) newErrors.heightCm = "Height must be greater than 0";
      if (!form.weightKg) newErrors.weightKg = "Weight is required";
      else if (Number(form.weightKg) <= 0) newErrors.weightKg = "Weight must be greater than 0";
      if (ageInMonths >= 6 && ageInMonths <= 59) {
        if (!form.muacCm) newErrors.muacCm = "MUAC is required";
        else if (Number(form.muacCm) <= 0) newErrors.muacCm = "MUAC must be greater than 0";
      }
      if (pregnancyEligible && form.isPregnant === "")
        newErrors.isPregnant = "Please record pregnancy status";
      if (pregnancyEligible && form.isPregnant === "true") {
        if (!form.muacCm) newErrors.muacCm = "MUAC is required for pregnant patients";
        else if (Number(form.muacCm) <= 0) newErrors.muacCm = "MUAC must be greater than 0";
      }
      if (showHemoglobin && form.hemoglobinGPerDl &&
        (!Number.isFinite(Number(form.hemoglobinGPerDl)) || Number(form.hemoglobinGPerDl) <= 0))
        newErrors.hemoglobinGPerDl = "Hemoglobin must be greater than 0";
      if (ageInMonths >= 0 && ageInMonths <= 60 && form.bilateralOedema === "")
        newErrors.bilateralOedema = "Please record whether bilateral oedema is present";
      const others = form.nutritionalSupplements.find(
        (supplement) => supplement.type === "Others"
      );
      if (others && !others.otherName?.trim()) {
        newErrors.nutritionalSupplements =
          "Please enter the name of the other nutritional supplement";
      }
    } else if (currentStep === 4 && mentalHealthEligible) {
      const unanswered = mentalHealthQuestions.filter((q) => !responses[q.key]);
      if (unanswered.length > 0) {
        newErrors.mentalHealth = `${unanswered.length} question(s) not answered`;
      }
    } else if (currentStep === 5 && mentalHealthEligible) {
      const others = form.nutritionalSupplements.find(
        (supplement) => supplement.type === "Others"
      );
      if (others && !others.otherName?.trim()) {
        newErrors.nutritionalSupplements =
          "Please enter the name of the other nutritional supplement";
      }
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleNextStep = () => {
    if (validateStep(step)) {
      setErrors({});
      setStep((s) => Math.min(finalStep, s + 1));
    }
  };

  const clearFieldError = (fieldName) => {
    setErrors((prev) => {
      const newErrors = { ...prev };
      delete newErrors[fieldName];
      return newErrors;
    });
  };

  const handleFormChange = (fieldName, value) => {
    // Clear error for this field if it has a value
    if (value) {
      clearFieldError(fieldName);
    }
  };

  const handleNirogIdChange = (value) => {
    currentNirogLookupId.current = value;
    setIsDataFromPrevious(false);
    setNirogSearchError("");
    setForm((previous) => ({
      ...previous,
      nirogId: value,
      campName: "",
      patientName: "",
      age: "",
      ageYears: "",
      ageMonthsInput: "",
      gender: "",
      address: "",
      schoolStatus: "",
      schoolNotAttendingReason: "",
      campStayYears: "",
      livesWithParents: "",
      familySize: "",
      heightCm: "",
      weightKg: "",
      muacCm: "",
      bilateralOedema: "",
      isPregnant: "",
      hemoglobinGPerDl: "",
      nutritionalSupplements: [],
    }));
    setResponses({});
    setReferralOrg("");
    setErrors({});
    handleFormChange("nirogId", value);
  };

  const handleSchoolStatusChange = (value) => {
    setForm((prev) => ({
      ...prev,
      schoolStatus: value,
      ...(value === "attending" ? { schoolNotAttendingReason: "" } : {}),
    }));
    if (value === "attending") {
      clearFieldError("schoolNotAttendingReason");
    }
    handleFormChange("schoolStatus", value);
  };

  const handleResponseChange = (key, value) => {
    // Clear mental health error if any question is answered
    if (value) {
      clearFieldError("mentalHealth");
    }
  };

  // Authentication check
  useEffect(() => {
    const init = async () => {
      await fetchUser();
      setAuthChecked(true);
    };
    init();
  }, [fetchUser]);

  // Redirect if not authenticated
  useEffect(() => {
    if (!authChecked) return;
    if (!user) {
      router.push("/auth/login");
      return;
    }
  }, [authChecked, user, router]);

  useEffect(() => {
    if (!authChecked || authLoading || !draftOwnerId) return;

    let active = true;
    setDraftOwnerReady(null);
    setDraftCandidate(null);
    setDraftStatus("");

    getAssessmentDraft(draftOwnerId)
      .then((draft) => {
        if (!active) return;
        if (draft?.version === 1 && draft.form && typeof draft.form === "object") {
          setDraftCandidate(draft);
        } else {
          setDraftOwnerReady(draftOwnerId);
        }
      })
      .catch((error) => {
        if (!active) return;
        console.error("Failed to load assessment draft", error);
        setDraftStatus("Could not load the saved draft from this device.");
        setDraftOwnerReady(draftOwnerId);
      });

    return () => {
      active = false;
    };
  }, [authChecked, authLoading, draftOwnerId]);

  const refreshQueueCount = useCallback(async () => {
    if (!draftOwnerId) return;
    try {
      const queued = getQueuedAssessments(draftOwnerId);
      setQueuedCount(queued.length);
    } catch (error) {
      console.error("Unable to read the offline queue", error);
      setStatus(`Offline storage unavailable: ${error.message}`);
    }
  }, [draftOwnerId]);

  useEffect(() => {
    const id = setTimeout(() => {
      refreshQueueCount();
    }, 0);
    return () => clearTimeout(id);
  }, [refreshQueueCount]);

  // Search for existing patient by NIROG ID
  useEffect(() => {
    if (skipPatientLookup.current) {
      skipPatientLookup.current = false;
      return;
    }

    if (!form.nirogId || form.nirogId.length < 1) {
      currentNirogLookupId.current = "";
      setNirogSearchError("");
      setIsDataFromPrevious(false);
      return;
    }

    // Debounce the search
    const timer = setTimeout(async () => {
      const searchedNirogId = form.nirogId;
      currentNirogLookupId.current = searchedNirogId;
      setNirogSearchLoading(true);
      setNirogSearchError("");
      let localAssessment = null;
      const applyPreviousAssessment = (previous) => {
        if (currentNirogLookupId.current !== searchedNirogId) return;
        const previousAgeParts = getAgePartsFromStoredAge(previous.age);
        const previousAgeInMonths = getAgeInMonths(
          previousAgeParts.ageYears,
          previousAgeParts.ageMonthsInput
        );
        setForm((prev) => ({
          ...prev,
          campName: previous.campName || prev.campName,
          patientName: previous.patientName || prev.patientName,
          age: previousAgeInMonths === null
            ? prev.age
            : getStoredAgeFromMonths(previousAgeInMonths),
          ...(
            previous.age !== null && previous.age !== undefined
              ? previousAgeParts
              : {}
          ),
          gender: previous.gender || prev.gender,
          address: previous.address || prev.address,
          schoolStatus: previous.schoolStatus || prev.schoolStatus,
          schoolNotAttendingReason:
            previous.schoolStatus === "not_attending"
              ? previous.schoolNotAttendingReason || ""
              : "",
          campStayYears: previous.campStayYears?.toString() || prev.campStayYears,
          livesWithParents: previous.livesWithParents || prev.livesWithParents,
          familySize: previous.familySize?.toString() || prev.familySize,
        }));
        setIsDataFromPrevious(true);
      };
      try {
        localAssessment = getAssessmentByNirogId(
          draftOwnerId,
          searchedNirogId
        );
        if (!navigator.onLine && localAssessment) {
          applyPreviousAssessment(localAssessment);
          return;
        }
        const res = await fetch(
          `/api/patients/search?nirogId=${encodeURIComponent(searchedNirogId)}`
        );
        if (currentNirogLookupId.current !== searchedNirogId) return;
        if (res.ok) {
          const data = await res.json();
          if (data.found && data.data) {
            // Auto-populate the form with previous patient data
            applyPreviousAssessment(data.data);
            setNirogSearchError(""); // Clear any previous errors
          } else {
            if (!localAssessment) setIsDataFromPrevious(false);
            setNirogSearchError(""); // New patient - no error
          }
        } else {
          const error = await res.json();
          if (localAssessment) {
            applyPreviousAssessment(localAssessment);
          } else {
            setNirogSearchError(error.error || "Search failed");
            setIsDataFromPrevious(false);
          }
        }
      } catch (error) {
        if (currentNirogLookupId.current !== searchedNirogId) return;
        console.error("Search error:", error);
        if (localAssessment) {
          applyPreviousAssessment(localAssessment);
        } else {
          setNirogSearchError(
            navigator.onLine
              ? "Search failed. Please try again."
              : "No saved record is available offline."
          );
          setIsDataFromPrevious(false);
        }
      } finally {
        if (currentNirogLookupId.current === searchedNirogId) {
          setNirogSearchLoading(false);
        }
      }
    }, 500); // Debounce for 500ms

    return () => clearTimeout(timer);
  }, [form.nirogId, draftOwnerId]);

  const syncQueue = useCallback(async () => {
    if (!draftOwnerId || typeof navigator === "undefined" || !navigator.onLine) return;
    setSyncing(true);
    try {
      const result = await syncAssessments(draftOwnerId);
      await refreshQueueCount();
      if (result.status === "synced") {
        setStatus("Offline data synchronized.");
      }
    } catch (error) {
      console.error("Offline assessment sync failed", error);
      setStatus(`Sync failed: ${error.message}`);
    } finally {
      setSyncing(false);
    }
  }, [draftOwnerId, refreshQueueCount]);

  useEffect(() => {
    const updateOnlineStatus = () => {
      setIsOnline(navigator.onLine);
    };
    updateOnlineStatus();
    const onlineHandler = () => {
      setIsOnline(true);
      syncQueue();
    };
    const offlineHandler = () => setIsOnline(false);
    window.addEventListener("online", onlineHandler);
    window.addEventListener("offline", offlineHandler);
    return () => {
      window.removeEventListener("online", onlineHandler);
      window.removeEventListener("offline", offlineHandler);
    };
  }, [syncQueue]);

  useEffect(() => {
    if (draftOwnerReady === draftOwnerId && isOnline) syncQueue();
  }, [draftOwnerReady, draftOwnerId, isOnline, syncQueue]);

  const ageInMonths = getAgeInMonths(form.ageYears, form.ageMonthsInput);
  const mentalHealthEligible =
    ageInMonths !== null && ageInMonths >= 72;
  const finalStep = mentalHealthEligible ? 5 : 3;
  const updateAgeInput = (field, value) => {
    const nextYears = field === "ageYears" ? value : form.ageYears;
    const nextMonths = field === "ageMonthsInput" ? value : form.ageMonthsInput;
    const nextAgeInMonths = getAgeInMonths(nextYears, nextMonths);

    setForm((previous) => {
      const ageYears = field === "ageYears" ? value : previous.ageYears;
      const ageMonthsInput =
        field === "ageMonthsInput" ? value : previous.ageMonthsInput;
      const updatedAgeInMonths = getAgeInMonths(ageYears, ageMonthsInput);
      const pregnancyEligible =
        previous.gender === "Female" &&
        updatedAgeInMonths !== null &&
        updatedAgeInMonths >= 120;
      const isPregnant = pregnancyEligible ? previous.isPregnant : "";
      const muacStillApplies =
        (updatedAgeInMonths >= 6 && updatedAgeInMonths <= 59) ||
        (pregnancyEligible && isPregnant === "true");

      return {
        ...previous,
        ageYears,
        ageMonthsInput,
        age: updatedAgeInMonths === null
          ? ""
          : getStoredAgeFromMonths(updatedAgeInMonths),
        isPregnant,
        muacCm: muacStillApplies ? previous.muacCm : "",
        hemoglobinGPerDl:
          updatedAgeInMonths !== null && updatedAgeInMonths >= 120
            ? previous.hemoglobinGPerDl
            : "",
      };
    });

    if (nextAgeInMonths !== null) clearFieldError("age");
  };
  const pregnancyEligible =
    form.gender === "Female" && ageInMonths !== null && ageInMonths >= 120;
  const showPregnancyMuac =
    pregnancyEligible && form.isPregnant === "true";
  const showChildMuac =
    ageInMonths >= 6 && ageInMonths <= 59;
  const showMuac = showChildMuac || showPregnancyMuac;
  const showHemoglobin = form.isPregnant === "true";

  const bmi = calculateBMI(form?.weightKg, form?.heightCm);
  const bmiZScore = calculateBMIZScore({ bmi, ageMonths: ageInMonths, gender: form?.gender });
  const bmiCategory = getBMICategory(bmiZScore);
  const whzScore = calculateWHZScore({
    weightKg: Number(form.weightKg),
    heightCm: Number(form.heightCm),
    ageMonths: ageInMonths,
    gender: form.gender,
  });
  const acuteMalnutritionStatus = getAcuteMalnutritionStatus({
    whzScore,
    muacCm: form.muacCm,
    bilateralOedema: form.bilateralOedema === ""
      ? null
      : form.bilateralOedema === "true",
    ageMonths: ageInMonths,
  });
  const malnutritionResult = (() => {
    if (ageInMonths === null) {
      return {
        message: "Enter age to determine the appropriate nutrition result.",
        items: [],
      };
    }
    if (ageInMonths < 0 || ageInMonths > 60) {
      return {
        message: "Not applicable for patients older than 5 years.",
        items: [],
      };
    }

    const whzCategory = Number.isFinite(whzScore)
      ? whzScore < -3
        ? "SAM"
        : whzScore < -2
          ? "MAM"
          : "Normal"
      : null;
    const muac = Number(form.muacCm);
    const hasMuac =
      form.muacCm !== "" && Number.isFinite(muac) && muac > 0;
    const muacApplies = ageInMonths >= 6 && ageInMonths <= 59;
    const muacCategory = muacApplies && hasMuac
      ? muac < 11.5
        ? "SAM"
        : muac < 12.5
          ? "MAM"
          : "Normal"
      : null;
    const categoryLabels = {
      SAM: "Severe Acute Malnutrition (SAM)",
      MAM: "Moderate Acute Malnutrition (MAM)",
      Normal: "Normal",
    };
    const results = [
      {
        category: whzCategory || "N/A",
        label: whzCategory
          ? `${categoryLabels[whzCategory]} by WHZ`
          : "WHZ: N/A (not calculable)",
      },
      {
        category: muacCategory || "N/A",
        label: muacCategory
          ? `${categoryLabels[muacCategory]} by MUAC`
          : `MUAC: N/A (${muacApplies ? "not available" : "not applicable for age"})`,
      },
    ];

    if (form.bilateralOedema === "true") {
      results.unshift({
        category: "SAM",
        label:
          "Severe Acute Malnutrition (SAM) by oedema",
      });
    }

    return { message: null, items: results };
  })();
  const pregnancyMuacStatus = getPregnancyMuacStatus({
    isPregnant: showPregnancyMuac,
    muacCm: form.muacCm,
  });
  const anemiaStatus = getAnemiaStatus({
    hemoglobinGPerDl: form.hemoglobinGPerDl,
    ageMonths: ageInMonths,
    gender: form.gender,
  });
  const adultStatusResultItems = [];
  if (pregnancyMuacStatus) {
    adultStatusResultItems.push({
      category:
        pregnancyMuacStatus === "Acute malnutrition"
          ? "SAM"
          : pregnancyMuacStatus === "No acute malnutrition"
            ? "Normal"
            : "N/A",
      label: `${pregnancyMuacStatus === "Acute malnutrition"
        ? "Acute Malnutrition"
        : pregnancyMuacStatus === "No acute malnutrition"
          ? "No Acute Malnutrition"
          : "Insufficient Data"
        } by MUAC`,
    });
  }
  if (form.hemoglobinGPerDl && anemiaStatus) {
    adultStatusResultItems.push({
      category:
        anemiaStatus === "Anemia"
          ? "SAM"
          : anemiaStatus === "No anemia"
            ? "Normal"
            : "N/A",
      label: `${anemiaStatus} by Hemoglobin`,
    });
  }
  adultStatusResultItems.push({
    category:
      bmiCategory === "Severe Thinness" || bmiCategory === "Obese"
        ? "SAM"
        : bmiCategory === "Thinness" || bmiCategory === "Overweight"
          ? "MAM"
          : bmiCategory === "Normal"
            ? "Normal"
            : "N/A",
    label: `${bmiCategory} by BAZ`,
  });
  const resultItems =
    ageInMonths !== null && ageInMonths > 60
      ? adultStatusResultItems
      : malnutritionResult.items;
  const resultMessage =
    ageInMonths !== null && ageInMonths > 60
      ? null
      : malnutritionResult.message;

  const hasDraftContent =
    step > 0 ||
    form.date !== getTodayDate() ||
    Object.entries(form).some(([key, value]) => {
      if (key === "date") return false;
      if (key === "surveyType") return value !== "new";
      if (key === "nutritionalSupplements") {
        return Array.isArray(value) && value.length > 0;
      }
      return value !== "" && value !== null && value !== undefined;
    }) ||
    Object.values(responses).some(Boolean) ||
    Boolean(referralOrg);

  useEffect(() => {
    if (!draftOwnerId || draftOwnerReady !== draftOwnerId || !hasDraftContent) {
      return;
    }

    const generation = draftGeneration.current;
    setDraftStatus("Saving draft...");
    const timeout = setTimeout(async () => {
      if (generation !== draftGeneration.current) return;
      try {
        await queueDraftWrite(() =>
          saveAssessmentDraft(draftOwnerId, {
            version: 1,
            form,
            responses,
            referralOrg,
            step,
          })
        );
        if (generation === draftGeneration.current) {
          setDraftStatus(
            `Draft saved at ${new Date().toLocaleTimeString()}`
          );
        }
      } catch (error) {
        console.error("Failed to save assessment draft", error);
        setDraftStatus("Draft could not be saved on this device.");
      }
    }, 500);

    return () => clearTimeout(timeout);
  }, [
    draftOwnerId,
    draftOwnerReady,
    form,
    hasDraftContent,
    queueDraftWrite,
    referralOrg,
    responses,
    step,
  ]);

  const restoreDraft = () => {
    if (!draftCandidate) return;
    const draft = draftCandidate;
    currentNirogLookupId.current = String(draft.form.nirogId || "");
    skipPatientLookup.current = Boolean(draft.form.nirogId);
    const draftAgeParts =
      draft.form.ageYears !== undefined &&
        draft.form.ageMonthsInput !== undefined
        ? {
          ageYears: draft.form.ageYears,
          ageMonthsInput: draft.form.ageMonthsInput,
        }
        : getAgePartsFromStoredAge(draft.form.age);
    const draftAgeInMonths = getAgeInMonths(
      draftAgeParts.ageYears,
      draftAgeParts.ageMonthsInput
    );
    setForm((current) => ({
      ...current,
      ...draft.form,
      ...draftAgeParts,
      age: draftAgeInMonths === null
        ? ""
        : getStoredAgeFromMonths(draftAgeInMonths),
    }));
    setResponses(
      draft.responses && typeof draft.responses === "object"
        ? draft.responses
        : {}
    );
    setReferralOrg(draft.referralOrg || "");
    const restoredMentalHealthEligible =
      draftAgeInMonths !== null && draftAgeInMonths >= 72;
    setStep(
      Number.isInteger(draft.step)
        ? restoredMentalHealthEligible
          ? Math.min(5, Math.max(0, draft.step))
          : Math.min(3, Math.max(0, draft.step))
        : 0
    );
    setErrors({});
    setNirogSearchError("");
    setIsDataFromPrevious(false);
    setDraftCandidate(null);
    setDraftOwnerReady(draftOwnerId);
    setDraftStatus("Draft restored.");
  };

  const discardDraft = async () => {
    if (!draftCandidate) return;
    draftGeneration.current += 1;
    setDraftActionBusy(true);
    try {
      await queueDraftWrite(() => clearAssessmentDraft(draftOwnerId));
      setDraftCandidate(null);
      setDraftOwnerReady(draftOwnerId);
      setDraftStatus("Saved draft discarded.");
    } catch (error) {
      console.error("Failed to discard assessment draft", error);
      setDraftStatus("Could not discard the saved draft. Please try again.");
    } finally {
      setDraftActionBusy(false);
    }
  };

  const finishSubmittedAssessment = async (message) => {
    draftGeneration.current += 1;
    setDraftOwnerReady(null);
    try {
      await queueDraftWrite(() => clearAssessmentDraft(draftOwnerId));
      setDraftStatus("");
    } catch (error) {
      console.error("Failed to clear submitted assessment draft", error);
      setDraftStatus("Assessment saved, but its local draft could not be cleared.");
    }
    setStatus(message);
    setTimeout(() => {
      resetForm();
      setDraftOwnerReady(draftOwnerId);
      setStatus("");
    }, 1500);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (step !== finalStep) return;
    setStatus("");
    if (!validateStep(finalStep)) return;
    if (!draftOwnerId) {
      setStatus("Sign in before saving an assessment.");
      return;
    }
    const assessmentForm = { ...form };
    delete assessmentForm.ageYears;
    delete assessmentForm.ageMonthsInput;
    const payload = {
      clientId: createAssessmentClientId(),
      ...assessmentForm,
      schoolNotAttendingReason:
        form.schoolStatus === "not_attending" &&
          form.schoolNotAttendingReason
          ? form.schoolNotAttendingReason
          : undefined,
      date: form.date ? new Date(form.date) : new Date(),
      age: Number(form.age),
      campStayYears: form.campStayYears
        ? Number(form.campStayYears)
        : undefined,
      familySize: form.familySize ? Number(form.familySize) : undefined,
      heightCm: Number(form.heightCm),
      weightKg: Number(form.weightKg),
      muacCm: showMuac && form.muacCm ? Number(form.muacCm) : undefined,
      bilateralOedema: ageInMonths <= 60
        ? form.bilateralOedema === "true"
        : undefined,
      isPregnant: pregnancyEligible
        ? form.isPregnant === "true"
        : undefined,
      hemoglobinGPerDl: showHemoglobin && form.hemoglobinGPerDl
        ? Number(form.hemoglobinGPerDl)
        : undefined,
      pregnancyMuacStatus: pregnancyMuacStatus || undefined,
      anemiaStatus: anemiaStatus || undefined,
      bmi: bmi,
      bmiZScore: bmiZScore,
      bmiCategory: bmiCategory,
      weightForHeightZScore: whzScore,
      acuteMalnutritionStatus: acuteMalnutritionStatus,
      nutritionalSupplements: form.nutritionalSupplements.map((s) => ({
        ...s,
        quantity: s.quantity ? Number(s.quantity) : undefined,
        unit: s.unit || undefined,
        otherName:
          s.type === "Others" ? s.otherName?.trim() || undefined : undefined,
      })),
      ...(mentalHealthEligible
        ? {
          mentalHealth: mentalPayload,
          mentalScore: totalScore,
          mentalRisk: riskStatus,
          referralOrg,
        }
        : {}),
    };
    const saveOnline = async () => {
      let res;
      try {
        res = await fetch("/api/patients", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
      } catch {
        await queueAssessment(draftOwnerId, payload);
        await finishSubmittedAssessment("✓ Server unreachable. Saved offline and will auto sync.");
        await refreshQueueCount();
        return;
      }
      if (!res.ok) {
        const error = await res.json().catch(() => null);
        if (res.status >= 500) {
          await queueAssessment(draftOwnerId, payload);
          await finishSubmittedAssessment(
            "✓ Server unavailable. Saved offline and will retry sync."
          );
          await refreshQueueCount();
          return;
        }
        const validationDetails = Array.isArray(error?.details)
          ? error.details
            .map((detail) =>
              [detail.field, detail.message].filter(Boolean).join(": ")
            )
            .join("; ")
          : "";
        throw new Error(
          [error?.error || "Unable to save assessment.", validationDetails]
            .filter(Boolean)
            .join(" — ")
        );
      }
      const result = await res.json();
      let successMessage = "✓ Assessment saved successfully!";
      try {
        await completeAssessmentSync(draftOwnerId, [result.assessment]);
      } catch (error) {
        console.error("Assessment saved online but could not be cached", error);
        successMessage = "✓ Assessment saved online. Local cache could not be updated.";
      }
      await finishSubmittedAssessment(successMessage);
    };

    if (typeof navigator === "undefined" || !navigator.onLine) {
      try {
        await queueAssessment(draftOwnerId, payload);
        await finishSubmittedAssessment("✓ Saved offline. We will sync when back online.");
        await refreshQueueCount();
      } catch (error) {
        setStatus(`Unable to save offline: ${error.message}`);
      }
      return;
    }

    try {
      await saveOnline();
    } catch (error) {
      setStatus(error.message);
    }
  };

  return (
    <main className="min-h-screen px-4 py-10">
      {draftCandidate && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="assessment-draft-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl dark:bg-slate-900">
            <h2
              id="assessment-draft-title"
              className="text-lg font-semibold text-slate-900 dark:text-slate-100"
            >
              Incomplete assessment found
            </h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
              Resume the draft saved on this device
              {draftCandidate.updatedAt
                ? ` at ${new Date(draftCandidate.updatedAt).toLocaleString()}.`
                : "."}
            </p>
            {draftStatus && (
              <p role="status" className="mt-2 text-sm text-red-600">
                {draftStatus}
              </p>
            )}
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={discardDraft}
                disabled={draftActionBusy}
                className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {draftActionBusy ? "Discarding..." : "Discard draft"}
              </button>
              <button
                type="button"
                onClick={restoreDraft}
                disabled={draftActionBusy}
                className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                Resume assessment
              </button>
            </div>
            <p className="mt-4 text-xs text-slate-500">
              Draft data is stored only in this browser on this device.
            </p>
          </div>
        </div>
      )}
      {!authChecked || authLoading ? (
        <div className="flex items-center justify-center min-h-screen bg-slate-50 dark:bg-slate-950">
          <div className="text-center">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-emerald-600 mx-auto mb-4"></div>
            <p className="text-slate-600 dark:text-slate-300">Verifying authentication...</p>
          </div>
        </div>
      ) : null}

      {authChecked && !user ? null : (
        <div className="mx-auto max-w-6xl space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-emerald-600">
                Field capture
              </p>
              <h1 className="text-3xl font-semibold text-slate-900 dark:text-slate-100">
                Patient assessment
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                Works offline. Auto-sync when connection resumes.
              </p>
              {draftStatus && !draftCandidate && (
                <p
                  role="status"
                  className="mt-1 text-xs text-slate-500 dark:text-slate-400"
                >
                  {draftStatus}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2 text-sm text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
                <span
                  className={`h-2.5 w-2.5 rounded-full ${isOnline ? "bg-emerald-500" : "bg-amber-400"
                    }`}
                />
                {isOnline ? "Online" : "Offline mode"}
                {queuedCount > 0 && (
                  <span className="ml-2 rounded-full bg-slate-900 px-2 py-0.5 text-xs font-semibold text-white">
                    {queuedCount} queued
                  </span>
                )}
                <button
                  type="button"
                  onClick={syncQueue}
                  className="ml-3 rounded-full border border-slate-200 px-2 py-1 text-xs font-semibold text-slate-700 hover:border-emerald-400 dark:border-slate-700 dark:text-slate-200"
                  disabled={syncing}
                >
                  Sync now
                </button>
              </div>
              <button
                type="button"
                onClick={async () => {
                  await logout();
                  router.push("/auth/login");
                }}
                className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:border-rose-400 hover:text-rose-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:text-rose-400"
              >
                <LogOut size={16} />
                Logout
              </button>
            </div>
          </div>

          <form
            onSubmit={handleSubmit}
            className="glass grid gap-6 rounded-3xl p-6 md:grid-cols-[1fr]"
          >
            <StepHeader
              step={step}
              mentalHealthEligible={mentalHealthEligible}
            />

            {step === 0 && (
              <section className="grid gap-4 md:grid-cols-1">
                <div className="rounded-2xl border border-slate-100 bg-white/80 p-4 shadow-sm">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Administrative Information
                  </h3>
                  <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="rounded-xl border border-slate-100 bg-white px-3 py-3">
                      <p className="text-sm font-semibold text-slate-800">
                        Date
                      </p>
                      <p className="text-xs text-slate-500">তারিখ</p>
                      <div className="mt-2 flex flex-col gap-2">
                        <input
                          type="date"
                          name="date"
                          value={form.date}
                          onChange={(e) => {
                            setForm((prev) => ({
                              ...prev,
                              date: e.target.value,
                            }));
                            handleFormChange("date", e.target.value);
                          }}
                          className={`w-full rounded-xl border bg-white px-3 py-2 text-sm text-slate-900 outline-none transition-colors ${errors.date
                            ? "border-red-300 focus:border-red-400 focus:ring-2 focus:ring-red-100"
                            : "border-slate-200 hover:border-slate-300 focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100"
                            } dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:ring-emerald-900/40`}
                        />
                        {form.date && (
                          <p className="text-xs font-medium text-emerald-600">
                            Selected:{" "}
                            {new Date(
                              form.date + "T00:00:00"
                            ).toLocaleDateString("en-US", {
                              weekday: "long",
                              year: "numeric",
                              month: "long",
                              day: "numeric",
                            })}
                          </p>
                        )}
                      </div>
                      {errors.date && (
                        <p className="mt-1 text-xs font-medium text-red-600">
                          {errors.date}
                        </p>
                      )}
                    </div>

                    <div className="rounded-xl border border-slate-100 bg-white px-3 py-3">
                      <p className="text-sm font-semibold text-slate-800">
                        Patient Type
                      </p>
                      <p className="text-xs text-slate-500">রোগীর ধরণ</p>
                      <div className="mt-2 flex flex-col gap-2 md:flex-row md:items-center md:gap-4">
                        <RadioPill
                          name="surveyType"
                          label="New Patient"
                          value="new"
                          checked={form.surveyType === "new"}
                          onChange={(value) => {
                            setForm((prev) => ({ ...prev, surveyType: value }));
                            handleFormChange("surveyType", value);
                          }}
                          error={errors.surveyType}
                        />
                        <RadioPill
                          name="surveyType"
                          label="Follow Up Patient"
                          value="followup"
                          checked={form.surveyType === "followup"}
                          onChange={(value) => {
                            setForm((prev) => ({ ...prev, surveyType: value }));
                            handleFormChange("surveyType", value);
                          }}
                          error={errors.surveyType}
                        />
                      </div>
                      {errors.surveyType && (
                        <p className="mt-2 text-xs font-medium text-red-600">
                          {errors.surveyType}
                        </p>
                      )}
                    </div>

                    {form.surveyType === "followup" && (
                      <div className="rounded-xl border border-slate-100 bg-white px-3 py-3">
                        <p className="text-sm font-semibold text-slate-800">
                          Which Follow Up?
                        </p>
                        <p className="text-xs text-slate-500">কোন ফলো-আপ?</p>
                        <div className="mt-2 flex flex-col gap-2 md:flex-row md:items-center md:gap-4">
                          <RadioPill
                            name="surveyStatus"
                            label="Malnutrition"
                            value="malnutrition"
                            checked={form.surveyStatus === "malnutrition"}
                            onChange={(value) => {
                              setForm((prev) => ({
                                ...prev,
                                surveyStatus: value,
                              }));
                              handleFormChange("surveyStatus", value);
                            }}
                            error={errors.surveyStatus}
                          />
                          <RadioPill
                            name="surveyStatus"
                            label="Mental Health"
                            value="mentalhealth"
                            checked={form.surveyStatus === "mentalhealth"}
                            onChange={(value) => {
                              setForm((prev) => ({
                                ...prev,
                                surveyStatus: value,
                              }));
                              handleFormChange("surveyStatus", value);
                            }}
                            error={errors.surveyStatus}
                          />
                        </div>
                        {errors.surveyStatus && (
                          <p className="mt-2 text-xs font-medium text-red-600">
                            {errors.surveyStatus}
                          </p>
                        )}
                      </div>
                    )}

                    <div className="rounded-xl border border-slate-100 bg-white px-3 py-3">
                      <p className="text-sm font-semibold text-slate-800">
                        NIROG ID
                      </p>
                      <p className="text-xs text-slate-500">নীরোগ আইডি</p>
                      <div className="mt-2 flex flex-col gap-2 md:flex-row md:items-center md:gap-4">
                        <Input
                          type="text"
                          value={form.nirogId}
                          onChange={(e) => handleNirogIdChange(e.target.value)}
                          error={errors.nirogId}
                          required
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </section>
            )}

            {step === 1 && (
              <section className="grid gap-4 md:grid-cols-1">
                {isDataFromPrevious && (
                  <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
                    <p className="font-semibold">
                      Previous Patient Record Found
                    </p>
                    <p className="text-xs mt-1">
                      The fields below are pre-filled from your last record. You
                      can edit them if needed, or skip to the next section.
                    </p>
                  </div>
                )}
                <div className="rounded-2xl border border-slate-100 bg-white/80 p-4 shadow-sm">
                  <h3 className="text-sm font-semibold text-slate-900">
                    General Information
                  </h3>

                  <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="rounded-xl border border-slate-100 bg-white px-3 py-3">
                      <p className="text-sm font-semibold text-slate-800">
                        Camp Name
                      </p>
                      <p className="text-xs text-slate-500">ক্যাম্পের নাম</p>
                      {isDataFromPrevious && (
                        <p className="text-xs text-amber-600 font-medium mt-1">
                          From previous record
                        </p>
                      )}
                      <div className="mt-2 flex flex-col gap-2 md:flex-row md:items-center md:gap-4">
                        <select
                          className={`mt-1 w-full rounded-xl border bg-white px-3 py-2 text-sm outline-none ${isDataFromPrevious ? "bg-amber-50 border-amber-200 dark:bg-amber-950 dark:border-amber-800 dark:text-amber-100" : ""} ${errors.campName
                            ? "border-red-300 focus:border-red-400 focus:ring-2 focus:ring-red-100"
                            : "border-slate-200 focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100"
                            }`}
                          value={form.campName}
                          onChange={(e) => {
                            setForm({ ...form, campName: e.target.value });
                            handleFormChange("campName", e.target.value);
                          }}
                          required
                        >
                          <option value="">Select</option>
                          {camps?.camps.map((camp) => (
                            <option key={camp} value={camp}>
                              {camp}
                            </option>
                          ))}
                        </select>
                      </div>
                      {errors.campName && (
                        <p className="mt-1 text-xs font-medium text-red-600">
                          {errors.campName}
                        </p>
                      )}
                    </div>

                    <div className="rounded-xl border border-slate-100 bg-white px-3 py-3">
                      <p className="text-sm font-semibold text-slate-800">
                        Patient Name
                      </p>
                      <p className="text-xs text-slate-500">রোগীর নাম</p>
                      {isDataFromPrevious && (
                        <p className="text-xs text-amber-600 font-medium mt-1 dark:text-amber-300">
                          From previous record
                        </p>
                      )}
                      <div className="mt-2 flex flex-col gap-2 md:flex-row md:items-center md:gap-4">
                        <Input
                          value={form.patientName}
                          onChange={(e) => {
                            setForm({ ...form, patientName: e.target.value });
                            handleFormChange("patientName", e.target.value);
                          }}
                          error={errors.patientName}
                          required
                        />
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-100 bg-white px-3 py-3">
                      <p className="text-sm font-semibold text-slate-800">
                        Age
                      </p>
                      <p className="text-xs text-slate-500">বয়স</p>
                      {isDataFromPrevious && (
                        <p className="text-xs text-amber-600 font-medium mt-1">
                          From previous record
                        </p>
                      )}
                      <div className="mt-2 grid grid-cols-2 gap-3">
                        <Input
                          label="Years (বছর)"
                          type="number"
                          min={0}
                          step={1}
                          value={form.ageYears}
                          onChange={(e) => updateAgeInput("ageYears", e.target.value)}
                        />
                        <Input
                          label="Months (মাস)"
                          type="number"
                          min={0}
                          max={11}
                          step={1}
                          value={form.ageMonthsInput}
                          onChange={(e) =>
                            updateAgeInput("ageMonthsInput", e.target.value)
                          }
                        />
                      </div>
                      {errors.age && (
                        <p className="mt-1 text-xs font-medium text-red-600">
                          {errors.age}
                        </p>
                      )}
                      <p className="mt-1 text-xs text-slate-500">
                        Enter 0–11 months. Example: 2 years 5 months → Years 2, Months 5.
                      </p>
                    </div>

                    <div className="rounded-xl border border-slate-100 bg-white px-3 py-3">
                      <p className="text-sm font-semibold text-slate-800">
                        Gender
                      </p>
                      <p className="text-xs text-slate-500">জেন্ডার</p>
                      {isDataFromPrevious && (
                        <p className="text-xs text-amber-600 font-medium mt-1">
                          From previous record
                        </p>
                      )}
                      <div className="mt-2 flex flex-col gap-2 md:flex-row md:items-center md:gap-4">
                        <select
                          className={`mt-1 w-full rounded-xl border bg-white px-3 py-2 text-sm outline-none ${isDataFromPrevious ? "bg-amber-50 border-amber-200 dark:bg-amber-950 dark:border-amber-800 dark:text-amber-100" : ""} ${errors.gender
                            ? "border-red-300 focus:border-red-400 focus:ring-2 focus:ring-red-100"
                            : "border-slate-200 focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100"
                            }`}
                          value={form.gender}
                          onChange={(e) => {
                            setForm((prev) => ({
                              ...prev,
                              gender: e.target.value,
                              ...(e.target.value !== "Female"
                                ? {
                                  isPregnant: "",
                                  muacCm: "",
                                  hemoglobinGPerDl: "",
                                }
                                : {}),
                            }));
                            handleFormChange("gender", e.target.value);
                          }}
                          required
                        >
                          <option value="">Select</option>
                          <option value="Female">Female</option>
                          <option value="Male">Male</option>
                          <option value="Other">Other</option>
                        </select>
                      </div>
                      {errors.gender && (
                        <p className="mt-1 text-xs font-medium text-red-600">
                          {errors.gender}
                        </p>
                      )}
                    </div>

                    <div className="rounded-xl border border-slate-100 bg-white px-3 py-3">
                      <p className="text-sm font-semibold text-slate-800">
                        Address
                      </p>
                      <p className="text-xs text-slate-500">ঠিকানা</p>
                      {isDataFromPrevious && (
                        <p className="text-xs text-amber-600 font-medium mt-1 dark:text-amber-300">
                          From previous record
                        </p>
                      )}
                      <div className="mt-2 flex flex-col gap-2 md:flex-row md:items-center md:gap-4">
                        <Input
                          type="text"
                          value={form.address}
                          onChange={(e) => {
                            setForm({ ...form, address: e.target.value });
                            handleFormChange("address", e.target.value);
                          }}
                          error={errors.address}
                          required
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </section>
            )}

            {step === 2 && (
              <section className="rounded-2xl border border-slate-100 bg-white/80 p-4 shadow-sm">
                {isDataFromPrevious && (
                  <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 mb-4 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
                    <p className="font-semibold">
                      Previous Patient Record Found
                    </p>
                    <p className="text-xs mt-1">
                      The fields below are pre-filled from your last record. You
                      can edit them if needed, or skip to the next section.
                    </p>
                  </div>
                )}
                <h3 className="text-sm font-semibold text-slate-900">
                  School & Family Background
                </h3>
                <div className="mt-4 space-y-4">
                  <div className="rounded-xl border border-slate-100 bg-white px-3 py-3">
                    <p className="text-sm font-semibold text-slate-800">
                      Current School Status
                    </p>
                    <p className="text-xs text-slate-500">
                      বর্তমান স্কুলের অবস্থা
                    </p>
                    {isDataFromPrevious && (
                      <p className="text-xs text-amber-600 font-medium mt-1">
                        From previous record
                      </p>
                    )}
                    <div className="mt-2 flex flex-col gap-2 md:flex-row md:items-center md:gap-4">
                      <RadioPill
                        name="schoolStatus"
                        label="Attending School"
                        value="attending"
                        checked={form.schoolStatus === "attending"}
                        onChange={handleSchoolStatusChange}
                        error={errors.schoolStatus}
                      />
                      <RadioPill
                        name="schoolStatus"
                        label="Not attending School"
                        value="not_attending"
                        checked={form.schoolStatus === "not_attending"}
                        onChange={handleSchoolStatusChange}
                        error={errors.schoolStatus}
                      />
                    </div>
                    {errors.schoolStatus && (
                      <p className="mt-2 text-xs font-medium text-red-600">
                        {errors.schoolStatus}
                      </p>
                    )}
                    {form.schoolStatus === "not_attending" && (
                      <div className="mt-4 border-t border-slate-100 pt-4 dark:border-slate-700">
                        <p
                          id="school-not-attending-reason-label"
                          className="text-sm font-semibold text-slate-800 dark:text-slate-100"
                        >
                          What is the main reason the child is not attending?
                          <span className="ml-1 text-rose-600" aria-hidden="true">
                            *
                          </span>
                        </p>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                          শিশুটি স্কুলে না যাওয়ার প্রধান কারণ কী?
                        </p>
                        <div
                          className="mt-2 flex flex-col items-start gap-2"
                          role="radiogroup"
                          aria-labelledby="school-not-attending-reason-label"
                          aria-required="true"
                          aria-describedby={
                            errors.schoolNotAttendingReason
                              ? "school-not-attending-reason-error"
                              : undefined
                          }
                        >
                          {[
                            ["malnutrition", "Malnutrition"],
                            ["other_illness", "Other illness"],
                            ["school_too_far", "School too far"],
                            ["parents_not_interested", "Parents not interested"],
                            ["need_to_work_help_family", "Need to work/ help family"],
                            ["early_age", "Early age (<4.5 yrs)"],
                          ].map(([value, label]) => (
                            <RadioPill
                              key={value}
                              name="schoolNotAttendingReason"
                              label={label}
                              value={value}
                              checked={form.schoolNotAttendingReason === value}
                              onChange={(selectedValue) => {
                                setForm((prev) => ({
                                  ...prev,
                                  schoolNotAttendingReason: selectedValue,
                                }));
                                handleFormChange(
                                  "schoolNotAttendingReason",
                                  selectedValue
                                );
                              }}
                              error={errors.schoolNotAttendingReason}
                            />
                          ))}
                        </div>
                        {errors.schoolNotAttendingReason && (
                          <p
                            id="school-not-attending-reason-error"
                            className="mt-2 text-xs font-medium text-red-600"
                          >
                            {errors.schoolNotAttendingReason}
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="rounded-xl border border-slate-100 bg-white px-3 py-3">
                    <p className="text-sm font-semibold text-slate-800">
                      Duration of Stay in the Camp
                    </p>
                    <p className="text-xs text-slate-500">
                      ক্যাম্পে থাকার সময়কাল
                    </p>
                    {isDataFromPrevious && (
                      <p className="text-xs text-amber-600 font-medium mt-1">
                        From previous record
                      </p>
                    )}
                    <div className="mt-2 flex flex-wrap gap-2">
                      {[1, 2, 3, 4, 5, 6, 7, 8].map((year) => (
                        <RadioPill
                          key={year}
                          name="campStayYears"
                          label={`${year} ${year === 1 ? "Year" : "Years"}`}
                          value={String(year)}
                          checked={Number(form.campStayYears) === year}
                          onChange={(value) => {
                            setForm((prev) => ({
                              ...prev,
                              campStayYears: value,
                            }));
                            handleFormChange("campStayYears", value);
                          }}
                          error={errors.campStayYears}
                        />
                      ))}
                    </div>
                    {errors.campStayYears && (
                      <p className="mt-2 text-xs font-medium text-red-600">
                        {errors.campStayYears}
                      </p>
                    )}
                  </div>

                  <div className="rounded-xl border border-slate-100 bg-white px-3 py-3">
                    <p className="text-sm font-semibold text-slate-800">
                      Do you live with your parents?
                    </p>
                    {isDataFromPrevious && (
                      <p className="text-xs text-amber-600 font-medium mt-1">
                        From previous record
                      </p>
                    )}
                    <p className="text-xs text-slate-500">
                      তুমি কি তোমার বাবা-মায়ের সাথে থাকো?
                    </p>
                    <div className="mt-2 flex flex-col gap-2 md:flex-row md:items-center md:gap-4">
                      <RadioPill
                        name="livesWithParents"
                        label="Yes"
                        value="yes"
                        checked={form.livesWithParents === "yes"}
                        onChange={(value) => {
                          setForm((prev) => ({
                            ...prev,
                            livesWithParents: value,
                          }));
                          handleFormChange("livesWithParents", value);
                        }}
                        error={errors.livesWithParents}
                      />
                      <RadioPill
                        name="livesWithParents"
                        label="No"
                        value="no"
                        checked={form.livesWithParents === "no"}
                        onChange={(value) => {
                          setForm((prev) => ({
                            ...prev,
                            livesWithParents: value,
                          }));
                          handleFormChange("livesWithParents", value);
                        }}
                        error={errors.livesWithParents}
                      />
                    </div>
                    {errors.livesWithParents && (
                      <p className="mt-2 text-xs font-medium text-red-600">
                        {errors.livesWithParents}
                      </p>
                    )}
                  </div>

                  <div className="rounded-xl border border-slate-100 bg-white px-3 py-3">
                    <p className="text-sm font-semibold text-slate-800">
                      How many members are there in your family?
                    </p>
                    <p className="text-xs text-slate-500">
                      তোমার পরিবারের কতজন সদস্য আছে?
                    </p>
                    {isDataFromPrevious && (
                      <p className="text-xs text-amber-600 font-medium mt-1">
                        From previous record
                      </p>
                    )}
                    <div className="mt-2 flex flex-wrap gap-2">
                      {[2, 3, 4, 5, 6, 7, 8, 9, 10].map((num) => (
                        <RadioPill
                          key={num}
                          name="familySize"
                          label={String(num)}
                          value={String(num)}
                          checked={Number(form.familySize) === num}
                          onChange={(value) => {
                            setForm((prev) => ({ ...prev, familySize: value }));
                            handleFormChange("familySize", value);
                          }}
                          error={errors.familySize}
                        />
                      ))}
                      <RadioPill
                        name="familySize"
                        label="10+"
                        value="10"
                        checked={Number(form.familySize) === 10}
                        onChange={(value) => {
                          setForm((prev) => ({ ...prev, familySize: value }));
                          handleFormChange("familySize", value);
                        }}
                        error={errors.familySize}
                      />
                    </div>
                    {errors.familySize && (
                      <p className="mt-2 text-xs font-medium text-red-600">
                        {errors.familySize}
                      </p>
                    )}
                  </div>
                </div>
              </section>
            )}

            {step === 3 && (
              <section className="rounded-2xl border border-slate-100 bg-white/80 p-4 shadow-sm">
                <h3 className="text-sm font-semibold text-slate-900">
                  Malnutrition Assessment
                </h3>
                <div className="mt-3 grid gap-3 md:grid-cols-2">
                  <Input
                    label={
                      ageInMonths !== null && ageInMonths < 24
                        ? "Recumbent length (cm)"
                        : ageInMonths !== null && ageInMonths <= 60
                          ? "Standing height (cm)"
                          : "Height (cm)"
                    }
                    type="number"
                    min={0}
                    step="any"
                    value={form.heightCm}
                    onChange={(e) => {
                      setForm({ ...form, heightCm: e.target.value });
                      handleFormChange("heightCm", e.target.value);
                    }}
                    error={errors.heightCm}
                  />
                  <Input
                    label="Weight (kg)"
                    type="number"
                    value={form.weightKg}
                    onChange={(e) => {
                      setForm({ ...form, weightKg: e.target.value });
                      handleFormChange("weightKg", e.target.value);
                    }}
                    error={errors.weightKg}
                  />

                  {pregnancyEligible && (
                    <fieldset className="w-full">
                      <legend className="text-sm font-medium text-slate-700 dark:text-slate-200">
                        Is the patient pregnant?
                      </legend>
                      <div className="mt-2 flex gap-4">
                        {[
                          { label: "Yes", value: "true" },
                          { label: "No", value: "false" },
                        ].map((option) => (
                          <label key={option.value} className="flex items-center gap-2 text-sm text-slate-700">
                            <input
                              type="radio"
                              name="isPregnant"
                              value={option.value}
                              checked={form.isPregnant === option.value}
                              onChange={(e) => {
                                setForm((prev) => ({
                                  ...prev,
                                  isPregnant: e.target.value,
                                  ...(e.target.value === "false"
                                    ? { muacCm: "", hemoglobinGPerDl: "" }
                                    : {}),
                                }));
                                handleFormChange("isPregnant", e.target.value);
                              }}
                            />
                            {option.label}
                          </label>
                        ))}
                      </div>
                      {errors.isPregnant && (
                        <p className="mt-1 text-xs font-medium text-red-600">
                          {errors.isPregnant}
                        </p>
                      )}
                    </fieldset>
                  )}

                  {showMuac && (<Input
                    label="MUAC (cm)"
                    type="number"
                    min={0}
                    step="any"
                    value={form.muacCm}
                    onChange={(e) => {
                      setForm({ ...form, muacCm: e.target.value });
                      handleFormChange("muacCm", e.target.value);
                    }}
                    error={errors.muacCm}
                  />)}

                  {showPregnancyMuac && (
                    <div className="w-full">
                      <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                        Pregnancy malnutrition status
                      </p>
                      <p className="mt-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900">
                        {pregnancyMuacStatus}
                      </p>
                    </div>
                  )}

                  {showHemoglobin && (
                    <div className="w-full">
                      <Input
                        label="Hemoglobin (g/dL)"
                        type="number"
                        min={0}
                        step="0.1"
                        value={form.hemoglobinGPerDl}
                        onChange={(e) => {
                          setForm({ ...form, hemoglobinGPerDl: e.target.value });
                          handleFormChange("hemoglobinGPerDl", e.target.value);
                        }}
                        error={errors.hemoglobinGPerDl}
                      />
                      {form.hemoglobinGPerDl && (
                        <p className="mt-1 text-sm text-slate-700 dark:text-slate-200">
                          {anemiaStatus === "Not classified"
                            ? "No anemia cutoff configured for age over 19 years."
                            : `${anemiaStatus}${ageInMonths < 144
                              ? " (cutoff: <11.5 g/dL)"
                              : " (cutoff: <12 g/dL)"
                            }`}
                        </p>
                      )}
                    </div>
                  )}

                  {ageInMonths >= 0 && ageInMonths <= 60 && (
                    <div className="w-full">
                      <label className="text-sm font-medium text-slate-700 dark:text-slate-200">
                        Bilateral pitting oedema
                      </label>
                      <select
                        className={`mt-1 w-full rounded-xl border bg-white px-3 py-2 text-sm text-slate-900 outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 ${errors.bilateralOedema
                          ? "border-red-300 focus:border-red-400 focus:ring-2 focus:ring-red-100"
                          : "border-slate-200 focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100"
                          }`}
                        value={form.bilateralOedema}
                        onChange={(e) => {
                          setForm({ ...form, bilateralOedema: e.target.value });
                          handleFormChange("bilateralOedema", e.target.value);
                        }}
                      >
                        <option value="">Select</option>
                        <option value="true">Present</option>
                        <option value="false">Absent</option>
                      </select>
                      {errors.bilateralOedema && (
                        <p className="mt-1 text-xs font-medium text-red-600">
                          {errors.bilateralOedema}
                        </p>
                      )}
                    </div>
                  )}

                  {/* <Input
                    label="BMI (kg/m2)"
                    type="number"
                    value={(form.weightKg / ((form.heightCm / 100) ** 2)).toFixed(2) || ""}
                    onChange={(e) => {
                      setForm({ ...form, bmi: e.target.value });
                      handleFormChange("bmi", e.target.value);
                    }}
                    error={errors.bmi}
                  /> */}



                  <div className="w-full">
                    <p className="text-sm font-medium text-slate-700 mt-1">Z Score: </p>
                    {ageInMonths === null ? (
                      <div className="mt-1 w-full rounded-xl border bg-white px-3 py-2 text-sm text-slate-500">
                        Enter age to determine the appropriate nutrition status.
                      </div>
                    ) : ageInMonths <= 60 ? (
                      <div className="mt-1 w-full rounded-xl border bg-white px-3 py-2 text-sm outline-none transition-colors border-slate-200 focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100">
                        WHZ: {whzScore === null ? "N/A" : whzScore.toFixed(2)}
                      </div>
                    ) : (<div className="mt-1 w-full rounded-xl border bg-white px-3 py-2 text-sm outline-none transition-colors border-slate-200 focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100">
                      BMI: {bmi} - BAZ {bmiZScore === null ? "N/A" : `: ${bmiZScore}`}
                    </div>)}
                  </div>

                  <div className="w-full">
                    <p className="text-sm font-medium text-slate-700 dark:text-slate-200 mt-1">
                      Malnutrition Status:
                    </p>
                    <div
                      role="status"
                      className="mt-1 flex w-full flex-wrap gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      {resultMessage ? (
                        <span>{resultMessage}</span>
                      ) : (
                        resultItems.map((item, index) => (
                          <span
                            key={`${item.label}-${index}`}
                            className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold ${item.category === "SAM"
                              ? "border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200"
                              : item.category === "MAM"
                                ? "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200"
                                : item.category === "Normal"
                                  ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200"
                                  : "border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                              }`}
                          >
                            {item.label}
                          </span>
                        ))
                      )}
                    </div>
                  </div>


                  {/* <div className="w-full">
                    <p className="text-sm font-medium text-slate-700 mt-1">MUAC Status: </p>
                    <p className="mt-1 w-full rounded-xl border bg-white px-3 py-2 text-sm outline-none transition-colors border-slate-200 focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100">{form.muacCm ? (form.muacCm < 11.5 ? "Severe Acute Malnutrition" : form.muacCm >= 11.5 && form.muacCm < 12.5 ? "Moderate Acute Malnutrition" : "Normal") : "N/A"}</p>
                  </div> */}

                  <div className="col-span-2 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-slate-800">
                        Nutritional Supplements
                      </p>
                      <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">
                        {form.nutritionalSupplements.length} selected
                      </span>
                    </div>
                    <p className="text-xs text-slate-500">
                      Select one or more supplements patient is taking
                    </p>
                    {errors.nutritionalSupplements && (
                      <p className="text-xs font-medium text-red-600">
                        {errors.nutritionalSupplements}
                      </p>
                    )}
                    <div className="rounded-xl border border-slate-100 bg-white p-2.5">
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
                        {nutritionalSupplements.map((supplement) => {
                          const selectedSupplement =
                            form.nutritionalSupplements.find(
                              (s) => s.type === supplement
                            );
                          return (
                            <div
                              key={supplement}
                              className={`rounded-lg border p-2.5 transition-colors ${selectedSupplement
                                ? "border-emerald-300 bg-emerald-50/60"
                                : "border-slate-200 bg-white hover:border-slate-300"
                                }`}
                            >
                              <label className="flex min-h-6 cursor-pointer items-start gap-2">
                                <input
                                  type="checkbox"
                                  checked={!!selectedSupplement}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      setForm((prev) => ({
                                        ...prev,
                                        nutritionalSupplements: [
                                          ...prev.nutritionalSupplements,
                                          {
                                            type: supplement,
                                            quantity: "",
                                            unit: "Piece",
                                            ...(supplement === "Others"
                                              ? { otherName: "" }
                                              : {}),
                                          },
                                        ],
                                      }));
                                    } else {
                                      setForm((prev) => ({
                                        ...prev,
                                        nutritionalSupplements:
                                          prev.nutritionalSupplements.filter(
                                            (s) => s.type !== supplement
                                          ),
                                      }));
                                    }
                                  }}
                                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                                />
                                <span className="text-sm font-medium leading-5 text-slate-700">
                                  {supplement}
                                </span>
                              </label>
                              {selectedSupplement && (
                                <div className="mt-2 space-y-2 pl-6">
                                  {supplement === "Others" && (
                                    <input
                                      type="text"
                                      maxLength={200}
                                      placeholder="Enter supplement name"
                                      aria-label="Other nutritional supplement name"
                                      value={selectedSupplement.otherName || ""}
                                      onChange={(e) => {
                                        setForm((prev) => ({
                                          ...prev,
                                          nutritionalSupplements:
                                            prev.nutritionalSupplements.map((s) =>
                                              s.type === "Others"
                                                ? { ...s, otherName: e.target.value }
                                                : s
                                            ),
                                        }));
                                        if (e.target.value.trim()) {
                                          clearFieldError("nutritionalSupplements");
                                        }
                                      }}
                                      className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100"
                                    />
                                  )}
                                  <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                                    <input
                                      type="number"
                                      min={0}
                                      step="any"
                                      placeholder="Quantity"
                                      aria-label={`${supplement} quantity`}
                                      value={selectedSupplement.quantity}
                                      onChange={(e) => {
                                        setForm((prev) => ({
                                          ...prev,
                                          nutritionalSupplements:
                                            prev.nutritionalSupplements.map((s) =>
                                              s.type === supplement
                                                ? { ...s, quantity: e.target.value }
                                                : s
                                            ),
                                        }));
                                        handleFormChange(
                                          "nutritionalSupplements",
                                          e.target.value
                                        );
                                      }}
                                      className="min-w-0 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100"
                                    />
                                    <select
                                      aria-label={`${supplement} unit`}
                                      value={selectedSupplement.unit}
                                      onChange={(e) => {
                                        setForm((prev) => ({
                                          ...prev,
                                          nutritionalSupplements:
                                            prev.nutritionalSupplements.map((s) =>
                                              s.type === supplement
                                                ? { ...s, unit: e.target.value }
                                                : s
                                            ),
                                        }));
                                        handleFormChange(
                                          "nutritionalSupplements",
                                          e.target.value
                                        );
                                      }}
                                      className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100"
                                    >
                                      <option value="">Unit</option>
                                      <option value="Spoon">Spoon</option>
                                      <option value="Piece">Piece</option>
                                    </select>
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              </section>
            )}

            {mentalHealthEligible && step === 4 && (
              <section className="rounded-2xl border border-slate-100 bg-white/80 p-4 shadow-sm">
                <h3 className="text-sm font-semibold text-slate-900">
                  Mental Health Assessment
                </h3>
                <div className="mt-4 space-y-4">
                  {errors.mentalHealth && (
                    <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-200">
                      {errors.mentalHealth}
                    </div>
                  )}
                  {mentalHealthQuestions.map((q) => (
                    <div
                      key={q.key}
                      className={`rounded-xl border bg-white px-3 py-3 ${errors[`mental_${q.key}`]
                        ? "border-red-300"
                        : "border-slate-100"
                        }`}
                    >
                      <p className="text-sm font-semibold text-slate-800">
                        {q.en}
                      </p>
                      <p className="text-xs text-slate-500">{q.bn}</p>
                      <div className="mt-2 flex flex-wrap gap-3">
                        {(q.customOptions || responseOptions).map((opt) => {
                          const optLabel =
                            typeof opt === "string" ? opt : opt.label;
                          return (
                            <label
                              key={optLabel}
                              className={`flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold ${responses[q.key] === optLabel
                                ? "border-emerald-400 bg-emerald-50 text-emerald-700"
                                : "border-slate-200 text-slate-700"
                                }`}
                            >
                              <input
                                type="radio"
                                className="hidden"
                                name={q.key}
                                value={optLabel}
                                checked={responses[q.key] === optLabel}
                                onChange={() => {
                                  setResponses((prev) => ({
                                    ...prev,
                                    [q.key]: optLabel,
                                  }));
                                  handleResponseChange(q.key, optLabel);
                                }}
                                required
                              />
                              {optLabel}
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {mentalHealthEligible && step === 5 && (
              <section className="space-y-4 rounded-2xl border border-slate-100 bg-white/80 p-4 shadow-sm">
                <h3 className="text-sm font-semibold text-slate-900">
                  Management Plan
                </h3>
                <p className="text-xs text-slate-600">
                  Total score is calculated from the mental health questionnaire
                  (Never=0, Sometimes=1, Often=2, Always=6).
                </p>
                <div className="space-y-3">
                  <PlanRow
                    label="Low Risk (Score: 0-9)"
                    score={totalScore}
                    active={riskStatus === "low"}
                  />
                  <PlanRow
                    label="Moderate Risk (Score: 10-24)"
                    score={totalScore}
                    active={riskStatus === "moderate"}
                    note="• Psychotherapy • Referral"
                  />
                  <PlanRow
                    label="High Risk (Score: >=25)"
                    score={totalScore}
                    active={riskStatus === "high"}
                    note="• Urgent referral"
                  />
                </div>

                <div className="pt-2">
                  <p className="mb-1 text-sm font-semibold text-slate-800">
                    পরামর্শ
                  </p>
                  <p className="text-xs leading-relaxed text-slate-600">
                    পরিবারের সদস্যদের সঙ্গে ভালো সময় কাটাবে এবং একে অপরকে
                    সাহায্য করবে। নিয়মিত খেলাধুলা করবে বা তোমার পছন্দের কাজগুলো
                    করবে যা তোমাকে আনন্দ দেয়। নিয়মিত পড়াশোনা করবে বা নতুন
                    কিছু শেখার চেষ্টা করবে। সব সময় ভালো দিন নিয়ে ভাববে এবং মন
                    ভালো রাখার চেষ্টা করবে। প্রতিদিন কিছু সময় স্ব-যত্নমূলক
                    ব্যায়াম করবে, যা মনকে শান্ত রাখতে সাহায্য করে। কোনো সমস্যা
                    হলে ঘনিষ্ঠ এবং বিশ্বাসযোগ্য কারো সঙ্গে কথা বলবে অথবা আমাদের
                    সাথে যোগাযোগ করবে।
                  </p>
                </div>

                <div className="pt-2">
                  <label className="text-sm font-semibold text-slate-800">
                    Referral
                  </label>
                  <select
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100"
                    value={referralOrg}
                    onChange={(e) => setReferralOrg(e.target.value)}
                  >
                    <option value="">Select organization</option>
                    <option value="IOM">
                      International Organization for Migration (IOM)
                    </option>
                    <option value="BRAC">BRAC</option>
                    <option value="CPI-YEAPSA">CPI-YEAPSA</option>
                    <option value="IRC">
                      International Rescue Committee (IRC)
                    </option>
                    <option value="HI">Handicap International (HI)</option>
                    <option value="MSF">Médecins Sans Frontières (MSF)</option>
                  </select>
                </div>
              </section>
            )}

            {status && (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
                {status}
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                {step > 0 && (
                  <button
                    type="button"
                    onClick={() => setStep((s) => Math.max(0, s - 1))}
                    className="rounded-2xl border border-slate-200 px-6 py-3 text-sm font-semibold text-slate-800 hover:border-slate-300"
                  >
                    Back
                  </button>
                )}
              </div>
              <div className="flex gap-2">
                {step < finalStep && (
                  <button
                    type="button"
                    onClick={handleNextStep}
                    className="rounded-2xl bg-slate-900 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-slate-300/70 disabled:opacity-50"
                  >
                    Next
                  </button>
                )}
                {step === finalStep && (
                  <button
                    type="submit"
                    className="rounded-2xl bg-linear-to-r from-sky-500 to-emerald-400 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-emerald-200/60"
                  >
                    Save assessment
                  </button>
                )}
              </div>
            </div>
          </form>
        </div>
      )
      }
    </main >
  );
}
