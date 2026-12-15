import { getUserFromRequest } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import Assessment from "@/models/Assessment";
import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";

export async function GET() {
  const user = await getUserFromRequest();
  if (!user)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await connectToDatabase();
  const query = user.role === "admin" ? {} : { createdBy: user.id };
  const assessments = await Assessment.find(query)
    .sort({ createdAt: -1 })
    .limit(200)
    .populate("createdBy", "name")
    .lean();
  return NextResponse.json({ assessments });
}

export async function POST(req) {
  const user = await getUserFromRequest();
  if (!user)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const data = await req.json();
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      return NextResponse.json({ error: "Invalid assessment" }, { status: 400 });
    }
    if (
      data.clientId !== undefined &&
      (typeof data.clientId !== "string" ||
        !data.clientId.trim() ||
        data.clientId.length > 128)
    ) {
      return NextResponse.json({ error: "Invalid clientId" }, { status: 400 });
    }
    await connectToDatabase();
    const clientId = typeof data.clientId === "string" && data.clientId
      ? data.clientId
      : randomUUID();
    const fields = Object.fromEntries(
      Object.entries(data).filter(
        ([key]) =>
          !["_id", "__v", "createdBy", "createdAt", "updatedAt"].includes(key)
      )
    );
    const ageInYears = Number(fields.age);
    if (
      Number.isFinite(ageInYears) &&
      ageInYears < 6
    ) {
      delete fields.mentalHealth;
      delete fields.mentalScore;
      delete fields.mentalRisk;
      delete fields.referralOrg;
    }
    const doc = await Assessment.findOneAndUpdate(
      { createdBy: user.id, clientId },
      { $setOnInsert: { ...fields, clientId, createdBy: user.id } },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
    ).lean();
    return NextResponse.json({ assessment: doc });
  } catch (error) {
    if (error.name === "ValidationError") {
      console.error(
        "Assessment validation failed for fields:",
        Object.keys(error.errors || {})
      );
    } else {
      console.error("Error saving assessment:", error);
    }
    const details =
      error.name === "ValidationError"
        ? Object.values(error.errors || {}).map((validationError) => ({
            field: validationError.path,
            message: validationError.message,
          }))
        : undefined;
    return NextResponse.json(
      {
        error: error.name === "ValidationError" ? "Invalid assessment data" : "Unable to save assessment",
        ...(details ? { details } : {}),
      },
      { status: error.name === "ValidationError" ? 400 : 500 }
    );
  }
}
