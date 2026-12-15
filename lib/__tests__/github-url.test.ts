import { describe, expect, it } from "vitest";
import {
  parseGithubPullRequestUrl,
  parseGithubRepoUrl,
  toHttpsUrlOrNull,
} from "../github-url";

describe("parseGithubRepoUrl", () => {
  it.each([
    ["スキームなし", "github.com/example-org/example-app"],
    ["https 付き", "https://github.com/example-org/example-app"],
    ["末尾に .git", "https://github.com/example-org/example-app.git"],
    ["末尾にスラッシュ", "github.com/example-org/example-app/"],
  ])(
    "%sの GitHub リポジトリ URL から、所有者とリポジトリ名を取り出す",
    (_label, repoUrl) => {
      expect(parseGithubRepoUrl(repoUrl)).toEqual({
        owner: "example-org",
        repo: "example-app",
      });
    },
  );

  it("ドットを含むリポジトリ名も取り出す", () => {
    expect(parseGithubRepoUrl("github.com/example-org/site.example")).toEqual({
      owner: "example-org",
      repo: "site.example",
    });
  });

  it.each([
    ["GitHub 以外のホスト", "gitlab.com/example-org/example-app"],
    ["リポジトリ名がない", "github.com/example-org"],
    ["リポジトリより深いパス", "github.com/example-org/example-app/pull/1"],
    ["GitHub に似せた別ホスト", "https://github.com.example.com/a/b"],
    ["空文字", ""],
  ])("%sの URL は、GitHub のリポジトリとして扱わない", (_label, repoUrl) => {
    expect(parseGithubRepoUrl(repoUrl)).toBeNull();
  });
});

describe("parseGithubPullRequestUrl", () => {
  it.each([
    ["PR のページ", "https://github.com/example-org/example-app/pull/123"],
    [
      "PR の差分タブ",
      "https://github.com/example-org/example-app/pull/123/files",
    ],
    [
      "コメントへのリンク",
      "https://github.com/example-org/example-app/pull/123#issuecomment-1",
    ],
  ])(
    "%sの URL から、所有者・リポジトリ名・PR 番号を取り出す",
    (_label, prUrl) => {
      expect(parseGithubPullRequestUrl(prUrl)).toEqual({
        owner: "example-org",
        repo: "example-app",
        number: 123,
      });
    },
  );

  it.each([
    ["issue", "https://github.com/example-org/example-app/issues/123"],
    [
      "GitLab のマージリクエスト",
      "https://gitlab.com/example-org/example-app/-/merge_requests/1",
    ],
    ["http", "http://github.com/example-org/example-app/pull/123"],
    ["番号が数字でない", "https://github.com/example-org/example-app/pull/abc"],
    ["番号の直後に文字が続く", "https://github.com/a/b/pull/123abc"],
  ])("%sの URL は、GitHub の PR として扱わない", (_label, prUrl) => {
    expect(parseGithubPullRequestUrl(prUrl)).toBeNull();
  });
});

describe("toHttpsUrlOrNull", () => {
  it("https の URL はそのままリンクに使う", () => {
    expect(toHttpsUrlOrNull("https://cursor.com/agents/bc-1")).toBe(
      "https://cursor.com/agents/bc-1",
    );
  });

  it.each([
    ["スクリプトを実行する URL", "javascript:alert(1)"],
    ["データを埋め込んだ URL", "data:text/html,<script>alert(1)</script>"],
    ["暗号化されていない URL", "http://cursor.com/agents/bc-1"],
    ["URL として読めない文字列", "not a url"],
    ["空文字", ""],
    ["値なし", null],
  ])("%sは、リンクに使わない", (_label, url) => {
    expect(toHttpsUrlOrNull(url)).toBeNull();
  });
});
