import { getUserFromRequest } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import Assessment from "@/models/Assessment";
import { NextResponse } from "next/server";

export async function POST(req) {
  const user = await getUserFromRequest();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const payload = await req.json();
    const items = payload?.assessments;
    if (!Array.isArray(items) || items.length > 100) {
      return NextResponse.json(
        { error: "Provide between 1 and 100 assessments per sync request" },
        { status: 400 }
      );
    }

    const clientIds = new Set();
    for (const item of items) {
      if (
        !item ||
        typeof item !== "object" ||
        typeof item.clientId !== "string" ||
        !item.clientId.trim() ||
        item.clientId.length > 128 ||
        clientIds.has(item.clientId)
      ) {
        return NextResponse.json(
          { error: "Each assessment must have a unique clientId" },
          { status: 400 }
        );
      }
      clientIds.add(item.clientId);
    }

    await connectToDatabase();
    const assessments = [];
    for (const item of items) {
      const fields = Object.fromEntries(
        Object.entries(item).filter(
          ([key]) =>
            ![
              "_id",
              "__v",
              "createdBy",
              "createdAt",
              "updatedAt",
              "syncStatus",
              "queuedAt",
            ].includes(key)
        )
      );
      try {
        const assessment = await Assessment.findOneAndUpdate(
          { createdBy: user.id, clientId: item.clientId },
          {
            $setOnInsert: {
              ...fields,
              createdBy: user.id,
              clientId: item.clientId,
            },
          },
          {
            new: true,
            upsert: true,
            runValidators: true,
            setDefaultsOnInsert: true,
          }
        ).lean();
        assessments.push(assessment);
      } catch (error) {
        if (error?.code !== 11000) throw error;
        const existing = await Assessment.findOne({
          createdBy: user.id,
          clientId: item.clientId,
        }).lean();
        if (!existing) throw error;
        assessments.push(existing);
      }
    }
    return NextResponse.json({ count: assessments.length, assessments });
  } catch (error) {
    if (error.name === "ValidationError") {
      console.error(
        "Offline assessment validation failed for fields:",
        Object.keys(error.errors || {})
      );
    } else {
      console.error("Offline assessment sync failed:", error);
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
        error:
          error.name === "ValidationError"
            ? "An offline assessment contains invalid data"
            : "Unable to sync offline assessments",
        ...(details ? { details } : {}),
      },
      { status: error.name === "ValidationError" ? 400 : 500 }
    );
  }
}
