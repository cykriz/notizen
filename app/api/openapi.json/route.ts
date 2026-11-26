import { NextResponse } from 'next/server';
import { getApiSession } from '@/lib/auth';
import { errorResponse } from '@/lib/apiHelpers';
import { getApiTagScope } from '@/lib/apiScope';
import { buildOpenApiSpec } from '@/lib/openapi';

// GET: the self-description an API client reads first (see the notizen-api skill).
export async function GET() {
  try {
    await getApiSession();
    return NextResponse.json(buildOpenApiSpec(getApiTagScope()));
  } catch (err) {
    return errorResponse(err);
  }
}
