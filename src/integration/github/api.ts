import { AppError } from "../../errors";

export type GitHubViewer = {
  login: string;
};

export type GitHubRepoSummary = {
  owner: string;
  name: string;
  fullName: string;
  isPrivate: boolean;
};

export type GitHubDeviceCode = {
  deviceCode: string;
  userCode: string;
  verificationUri: string;
  expiresIn: number;
  interval: number;
};

function githubHeaders(token: string): Record<string, string> {
  return {
    "Accept": "application/vnd.github+json",
    "Authorization": `Bearer ${token}`,
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "ai-guard",
  };
}

function isNotFoundResponse(status: number): boolean {
  return status === 404 || status === 403;
}

async function githubGet(path: string, token: string): Promise<Response> {
  const response = await fetch(`https://api.github.com${path}`, {
    method: "GET",
    headers: githubHeaders(token),
  });
  return response;
}

async function githubFormPost(url: string, params: URLSearchParams): Promise<Response> {
  return fetch(url, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/x-www-form-urlencoded",
      "User-Agent": "ai-guard",
    },
    body: params.toString(),
  });
}

export async function requestGitHubDeviceCode(clientId: string, scope = "repo"): Promise<GitHubDeviceCode> {
  const response = await githubFormPost(
    "https://github.com/login/device/code",
    new URLSearchParams({
      client_id: clientId,
      scope,
    })
  );

  if (!response.ok) {
    throw new AppError(
      "GITHUB_AUTH_FAILED",
      "Unable to start GitHub login flow. Please try again in a moment.",
      2
    );
  }

  const payload = (await response.json()) as {
    device_code?: string;
    user_code?: string;
    verification_uri?: string;
    expires_in?: number;
    interval?: number;
  };

  if (
    !payload.device_code ||
    !payload.user_code ||
    !payload.verification_uri ||
    typeof payload.expires_in !== "number"
  ) {
    throw new AppError("GITHUB_AUTH_FAILED", "GitHub login response was incomplete.", 2);
  }

  return {
    deviceCode: payload.device_code,
    userCode: payload.user_code,
    verificationUri: payload.verification_uri,
    expiresIn: payload.expires_in,
    interval: typeof payload.interval === "number" && payload.interval > 0 ? payload.interval : 5,
  };
}

export async function exchangeGitHubDeviceCodeForToken(
  clientId: string,
  deviceCode: string
): Promise<{
  status: "success" | "authorization_pending" | "slow_down";
  accessToken?: string;
}> {
  const response = await githubFormPost(
    "https://github.com/login/oauth/access_token",
    new URLSearchParams({
      client_id: clientId,
      device_code: deviceCode,
      grant_type: "urn:ietf:params:oauth:grant-type:device_code",
    })
  );

  if (!response.ok) {
    throw new AppError(
      "GITHUB_AUTH_FAILED",
      "GitHub login token exchange failed. Please retry login.",
      2
    );
  }

  const payload = (await response.json()) as {
    access_token?: string;
    error?: string;
  };

  if (payload.access_token) {
    return {
      status: "success",
      accessToken: payload.access_token,
    };
  }

  if (payload.error === "authorization_pending") {
    return { status: "authorization_pending" };
  }

  if (payload.error === "slow_down") {
    return { status: "slow_down" };
  }

  if (payload.error === "expired_token") {
    throw new AppError("GITHUB_AUTH_FAILED", "GitHub login code expired. Run `ai-guard auth login` again.", 2);
  }

  if (payload.error === "access_denied") {
    throw new AppError("GITHUB_AUTH_FAILED", "GitHub authorization was denied by the user.", 2);
  }

  throw new AppError("GITHUB_AUTH_FAILED", "GitHub login failed. Please run `ai-guard auth login` again.", 2);
}

export async function getGitHubViewer(token: string): Promise<GitHubViewer> {
  const response = await githubGet("/user", token);
  if (!response.ok) {
    throw new AppError(
      "GITHUB_AUTH_FAILED",
      "GitHub authentication failed. Ensure your token has valid scopes and has not expired.",
      2
    );
  }
  const payload = (await response.json()) as { login?: string };
  if (!payload.login) {
    throw new AppError("GITHUB_AUTH_FAILED", "GitHub authentication succeeded but login is unavailable.", 2);
  }
  return { login: payload.login };
}

export async function listAccessibleGitHubRepos(token: string, limit = 100): Promise<GitHubRepoSummary[]> {
  const response = await githubGet(
    `/user/repos?per_page=${Math.min(Math.max(limit, 1), 100)}&sort=updated&direction=desc&affiliation=owner,collaborator,organization_member`,
    token
  );

  if (!response.ok) {
    throw new AppError(
      "GITHUB_REPO_LIST_FAILED",
      "Failed to list GitHub repositories for the authenticated user.",
      2
    );
  }

  const payload = (await response.json()) as Array<{
    owner?: { login?: string };
    name?: string;
    full_name?: string;
    private?: boolean;
  }>;

  return payload
    .filter((repo) => repo.owner?.login && repo.name && repo.full_name)
    .map((repo) => ({
      owner: repo.owner?.login ?? "",
      name: repo.name ?? "",
      fullName: repo.full_name ?? "",
      isPrivate: Boolean(repo.private),
    }));
}

export async function assertGitHubRepoAccess(owner: string, repo: string, token: string): Promise<void> {
  const response = await githubGet(`/repos/${owner}/${repo}`, token);
  if (!response.ok) {
    if (isNotFoundResponse(response.status)) {
      throw new AppError(
        "GITHUB_ACCESS_DENIED",
        `Authenticated user does not have access to repository ${owner}/${repo}.`,
        2
      );
    }
    throw new AppError(
      "GITHUB_ACCESS_DENIED",
      `Failed to verify access for repository ${owner}/${repo}.`,
      2
    );
  }
}
