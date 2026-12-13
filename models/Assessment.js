import mongoose from "mongoose";

const nutritionalSupplementTypes = [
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
  "Others",
];

const MentalResponseSchema = new mongoose.Schema(
  {
    key: String,
    question: String,
    response: { type: String, enum: ["Never", "Sometimes", "Often", "Always", "Yes", "No", "Talk to family or friends", "Cry or get angry", "Spend time alone", "Use substances (e.g., cigarettes, alcohol, drugs)"] },
  },
  { _id: false }
);

const NutritionalSupplementSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: nutritionalSupplementTypes,
    },
    quantity: Number,
    unit: {
      type: String,
      enum: ["Spoon", "Piece"],
    },
    otherName: {
      type: String,
      trim: true,
      maxlength: 200,
    },
  },
  { _id: false }
);

const AssessmentSchema = new mongoose.Schema(
  {
    date: { type: Date, default: Date.now },
    surveyType: { type: String, enum: ["new", "followup"], default: "" },
    surveyStatus: { type: String, enum: ["malnutrition", "mentalhealth", ""], default: "" },
    nirogId: { type: String, default: "" },
    campName: { type: String, required: true },
    patientName: { type: String, required: true },
    age: { type: Number, required: true },
    address: { type: String, required: true },
    gender: { type: String, required: true },
    schoolStatus: {
      type: String,
      enum: ["attending", "not_attending"],
    },
    schoolNotAttendingReason: {
      type: String,
      enum: [
        "malnutrition",
        "other_illness",
        "school_too_far",
        "parents_not_interested",
        "need_to_work_help_family",
        "early_age",
      ],
    },
    campStayYears: {
      type: Number,
      min: 0,
      max: 10,
    },
    livesWithParents: {
      type: String,
      enum: ["yes", "no"],
    },
    familySize: {
      type: Number,
      min: 1,
    },
    heightCm: Number,
    weightKg: Number,
    muacCm: Number,
    bilateralOedema: Boolean,
    isPregnant: Boolean,
    hemoglobinGPerDl: Number,
    anemiaStatus: {
      type: String,
      enum: ["Anemia", "No anemia", "Not assessed", "Not classified"],
    },
    pregnancyMuacStatus: {
      type: String,
      enum: ["Acute malnutrition", "No acute malnutrition", "Insufficient data"],
    },
    bmi: Number,
    bmiZScore: Number,
    bmiCategory: {
      type: String,
      enum: ["Unknown", "Severe Thinness", "Thinness", "Normal", "Overweight", "Obese"],
    },
    weightForHeightZScore: Number,
    acuteMalnutritionStatus: {
      type: String,
      enum: ["SAM", "MAM", "No acute malnutrition", "Insufficient data"],
    },
    nutritionalSupplements: [NutritionalSupplementSchema],
    mentalScore: Number,
    mentalRisk: {
      type: String,
      enum: ["low", "moderate", "high"],
    },
    referralOrg: String,
    clientId: { type: String, default: undefined },
    mentalHealth: [MentalResponseSchema],
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

AssessmentSchema.index(
  { createdBy: 1, clientId: 1 },
  {
    unique: true,
    partialFilterExpression: { clientId: { $type: "string" } },
  }
);

const assessmentSchemaPaths = [
  "clientId",
  "schoolNotAttendingReason",
  "bilateralOedema",
  "isPregnant",
  "hemoglobinGPerDl",
  "anemiaStatus",
  "pregnancyMuacStatus",
  "weightForHeightZScore",
  "acuteMalnutritionStatus",
];
const cachedAssessment = mongoose.models.Assessment;
const cachedSupplementTypes =
  cachedAssessment?.schema
    .path("nutritionalSupplements")
    ?.schema?.path("type")?.enumValues || [];

if (
  cachedAssessment &&
  (!assessmentSchemaPaths.every((path) => cachedAssessment.schema.path(path)) ||
    !nutritionalSupplementTypes.every((type) =>
      cachedSupplementTypes.includes(type)
    ))
) {
  mongoose.deleteModel("Assessment");
}

export default mongoose.models.Assessment ||
  mongoose.model("Assessment", AssessmentSchema);
