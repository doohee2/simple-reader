import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getSupabaseClient } from "@/lib/supabase";
import { z } from "zod";

const SANITIZED_ERROR_MESSAGE = "요청을 처리할 수 없습니다.";

const FileIdSchema = z.string().trim().min(1);

const SyncUpsertItemSchema = z.object({
  id: z.string().trim().min(1),
  file_id: z.string().trim().min(1),
  page: z.number().int().min(1),
  type: z.enum(["bookmark", "memo"]),
  selected_text: z.string().default(""),
  content: z.string().default(""),
  updated_at: z.string().trim().min(1),
  deleted_at: z.string().trim().min(1).nullable().optional(),
});

const SyncPostBodySchema = z.object({
  upsertItems: z.array(SyncUpsertItemSchema).optional(),
  deleteOldBefore: z.string().trim().min(1).optional(),
});

// Supabase 조회 (Pull)
export async function GET(request: NextRequest) {
  try {
    const session = await auth();
    const userId = session?.user?.email || session?.user?.id;
    if (!session || !userId) {
      return NextResponse.json({ error: SANITIZED_ERROR_MESSAGE }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const parsedFileId = FileIdSchema.safeParse(searchParams.get("fileId"));

    if (!parsedFileId.success) {
      return NextResponse.json({ error: SANITIZED_ERROR_MESSAGE }, { status: 400 });
    }

    const fileId = parsedFileId.data;

    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from("pdf_metadata")
      .select("*")
      .eq("file_id", fileId)
      .eq("user_id", userId);

    if (error) {
      console.error("Supabase GET Error:", error);
      return NextResponse.json({ error: SANITIZED_ERROR_MESSAGE }, { status: 500 });
    }

    return NextResponse.json({ data: data || [] });
  } catch (error: unknown) {
    console.error("Sync GET Error:", error);
    return NextResponse.json({ error: SANITIZED_ERROR_MESSAGE }, { status: 500 });
  }
}

// Supabase 업로드 및 삭제 (Push)
export async function POST(request: NextRequest) {
  try {
    const session = await auth();
    const userId = session?.user?.email || session?.user?.id;
    if (!session || !userId) {
      return NextResponse.json({ error: SANITIZED_ERROR_MESSAGE }, { status: 401 });
    }

    const rawBody = await request.json().catch(() => null);
    const parsedBody = SyncPostBodySchema.safeParse(rawBody);

    if (!parsedBody.success) {
      return NextResponse.json({ error: SANITIZED_ERROR_MESSAGE }, { status: 400 });
    }

    const supabase = getSupabaseClient();
    const { upsertItems, deleteOldBefore } = parsedBody.data;

    // 1. 오래된 휴지통 항목 일괄 삭제 (옵션)
    if (deleteOldBefore) {
      const { error: deleteError } = await supabase
        .from("pdf_metadata")
        .delete()
        .eq("user_id", userId)
        .not("deleted_at", "is", null)
        .lt("deleted_at", deleteOldBefore);

      if (deleteError) {
        console.error("Supabase Delete Old Error:", deleteError);
      }
    }

    // 2. 항목 업서트 (추가 및 수정)
    if (upsertItems && upsertItems.length > 0) {
      // 보안: 화이트리스트 필드만 추출하고 user_id를 강제로 세션의 userId로 덮어씌움
      const safeItems = upsertItems.map((item) => ({
        id: item.id,
        file_id: item.file_id,
        page: item.page,
        type: item.type,
        selected_text: item.selected_text,
        content: item.content,
        updated_at: item.updated_at,
        deleted_at: item.deleted_at ?? null,
        user_id: userId,
      }));

      const { error: upsertError } = await supabase
        .from("pdf_metadata")
        .upsert(safeItems);

      if (upsertError) {
        console.error("Supabase Upsert Error:", upsertError);
        return NextResponse.json({ error: SANITIZED_ERROR_MESSAGE }, { status: 500 });
      }
    }

    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    console.error("Sync POST Error:", error);
    return NextResponse.json({ error: SANITIZED_ERROR_MESSAGE }, { status: 500 });
  }
}

// Supabase 일괄 삭제 (Delete All or by fileId)
export async function DELETE(request: NextRequest) {
  try {
    const session = await auth();
    const userId = session?.user?.email || session?.user?.id;
    if (!session || !userId) {
      return NextResponse.json({ error: SANITIZED_ERROR_MESSAGE }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const rawFileId = searchParams.get("fileId");

    let fileId: string | undefined;
    if (rawFileId !== null) {
      const parsedFileId = FileIdSchema.safeParse(rawFileId);
      if (!parsedFileId.success) {
        return NextResponse.json({ error: SANITIZED_ERROR_MESSAGE }, { status: 400 });
      }
      fileId = parsedFileId.data;
    }

    const supabase = getSupabaseClient();
    let query = supabase.from("pdf_metadata").delete().eq("user_id", userId);

    if (fileId) {
      query = query.eq("file_id", fileId);
    }

    const { error } = await query;

    if (error) {
      console.error("Supabase DELETE Error:", error);
      return NextResponse.json({ error: SANITIZED_ERROR_MESSAGE }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    console.error("Sync DELETE Error:", error);
    return NextResponse.json({ error: SANITIZED_ERROR_MESSAGE }, { status: 500 });
  }
}

