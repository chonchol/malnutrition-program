import { getUserFromRequest } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import Assessment from "@/models/Assessment";
import mongoose from "mongoose";
import { NextResponse } from "next/server";

const DEFAULT_PAGE_SIZE = 100;
const MAX_PAGE_SIZE = 500;

export async function GET(req) {
  const user = await getUserFromRequest();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const afterId = searchParams.get("afterId");
  const requestedLimit = Number(searchParams.get("limit") || DEFAULT_PAGE_SIZE);
  const limit = Math.min(
    Math.max(Number.isInteger(requestedLimit) ? requestedLimit : DEFAULT_PAGE_SIZE, 1),
    MAX_PAGE_SIZE
  );
  if (afterId && !mongoose.isValidObjectId(afterId)) {
    return NextResponse.json({ error: "Invalid sync cursor" }, { status: 400 });
  }

  try {
    await connectToDatabase();
    const query = user.role === "admin" ? {} : { createdBy: user.id };
    if (afterId) query._id = { $gt: new mongoose.Types.ObjectId(afterId) };

    const rows = await Assessment.find(query)
      .sort({ _id: 1 })
      .limit(limit + 1)
      .lean();
    const hasMore = rows.length > limit;
    const assessments = rows.slice(0, limit);
    const nextCursor = assessments.length
      ? String(assessments[assessments.length - 1]._id)
      : null;

    return NextResponse.json({ assessments, hasMore, nextCursor });
  } catch (error) {
    console.error("Assessment download sync failed:", error);
    return NextResponse.json(
      { error: "Unable to download assessments" },
      { status: 500 }
    );
  }
}
