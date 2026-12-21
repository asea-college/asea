// Deploy as govfund-dispatch with platform JWT verification enabled.
const headers = {
  "Access-Control-Allow-Origin": "https://asea-college.github.io",
  "Access-Control-Allow-Headers":
    "authorization,apikey,content-type,x-client-info",
  "Access-Control-Allow-Methods": "POST,OPTIONS",
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
};
const response = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers });
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS")
    return new Response(null, { status: 204, headers });
  if (req.method !== "POST") return response({ error: "POST required" }, 405);
  const base = Deno.env.get("SUPABASE_URL")!;
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const token = req.headers.get("Authorization");
  if (!token) return response({ error: "로그인 필요" }, 401);
  const adminHeaders = {
    apikey: key,
    Authorization: "Bearer " + key,
    "Content-Type": "application/json",
    Prefer: "return=representation",
  };
  const db = async (path: string, method = "GET", body?: unknown) => {
    const res = await fetch(base + "/rest/v1/" + path, {
      method,
      headers: adminHeaders,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!res.ok) throw Error("DB request failed");
    return res.status === 204 ? null : await res.json();
  };
  try {
    const auth = await fetch(base + "/auth/v1/user", {
      headers: { apikey: key, Authorization: token },
    });
    if (!auth.ok) return response({ error: "로그인 만료" }, 401);
    const user = await auth.json();
    const roles = await db(
      "gf_users?id=eq." +
        encodeURIComponent(user.id) +
        "&active=eq.true&select=role",
    );
    if (roles[0]?.role !== "admin")
      return response({ error: "관리자 권한 필요" }, 403);
    const githubToken = Deno.env.get("GOVFUND_GITHUB_TOKEN");
    if (!githubToken)
      return response(
        { error: "원격 시험 조회의 서버 연결 설정이 필요합니다" },
        503,
      );
    const bodyText = await req.text();
    if (bodyText.length > 2000)
      return response({ error: "요청 크기 초과" }, 413);
    const { source_id } = JSON.parse(bodyText);
    if (!/^[0-9a-f-]{36}$/i.test(source_id || ""))
      return response({ error: "출처 ID 확인 필요" }, 400);
    const sources = await db(
      "gf_source_sites?id=eq." + source_id + "&select=id",
    );
    if (!sources.length) return response({ error: "출처 없음" }, 404);
    const recent = await db(
      "gf_daily_runs?test_source_id=eq." +
        source_id +
        "&created_at=gte." +
        encodeURIComponent(new Date(Date.now() - 60000).toISOString()) +
        "&order=created_at.desc&limit=1",
    );
    if (recent.length)
      return response({ run_id: recent[0].id, status: recent[0].status });
    const id = crypto.randomUUID();
    const reportDate = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Seoul",
    }).format(new Date());
    await db("gf_daily_runs", "POST", {
      id,
      run_key: "test:" + id,
      report_date: reportDate,
      test_source_id: source_id,
    });
    const dispatch = await fetch(
      "https://api.github.com/repos/asea-college/asea/actions/workflows/govfund.yml/dispatches",
      {
        method: "POST",
        headers: {
          Authorization: "Bearer " + githubToken,
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ ref: "main", inputs: { queue_only: "true" } }),
      },
    );
    if (!dispatch.ok) {
      await db("gf_daily_runs?id=eq." + id, "PATCH", {
        status: "failed",
        error: "원격 작업 시작 실패; GitHub 작업 권한·워크플로 확인 필요",
      });
      return response({ error: "원격 작업 시작 실패", run_id: id }, 502);
    }
    return response({ run_id: id, status: "queued" });
  } catch {
    return response(
      { error: "시험 조회 요청 실패. 관리자 설정 확인 필요" },
      500,
    );
  }
});
