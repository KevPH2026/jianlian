import { describe, expect, it } from "vitest";
import {
  buildSearchQuery,
  homepageUrl,
  isSearchableBrandUrl,
  parseBraveResults,
  parseDuckDuckGoHtml,
  parseSerpApiResults,
  parseSo360Html,
  publicSearchConfigured,
} from "@/lib/outreach/public-search";

describe("公开搜索结果过滤", () => {
  it("丢掉 LinkedIn、Instagram 和常见非官网站点", () => {
    expect(isSearchableBrandUrl("https://www.linkedin.com/company/foo")).toBe(false);
    expect(isSearchableBrandUrl("https://instagram.com/foo")).toBe(false);
    expect(isSearchableBrandUrl("https://www.amazon.com/foo")).toBe(false);
    expect(isSearchableBrandUrl("https://en.wikipedia.org/wiki/Foo")).toBe(false);
    expect(isSearchableBrandUrl("https://www.tmall.com/foo")).toBe(false);
    expect(isSearchableBrandUrl("https://www.chinapp.com/paihang/chongwu")).toBe(false);
    expect(isSearchableBrandUrl("https://huaban.com/")).toBe(false);
    expect(isSearchableBrandUrl("https://qingshi-pets.example/about")).toBe(true);
  });

  it("核对从官网首页开始", () => {
    expect(homepageUrl("https://www.brand-site.com/blogs/news?x=1")).toBe("https://www.brand-site.com/");
    expect(homepageUrl("https://www.linkedin.com/company/foo")).toBeNull();
  });

  it("一句话会补上官网站点倾向，但不改已有官网说法", () => {
    expect(buildSearchQuery("找宠物用品品牌")).toBe("宠物用品品牌 官网");
    expect(buildSearchQuery("找独立站宠物用品品牌")).toBe("宠物用品品牌 官网");
    expect(buildSearchQuery("宠物品牌官网")).toBe("宠物品牌官网");
    expect(buildSearchQuery("independent pet treat brand")).toBe(
      "independent pet treat brand official site"
    );
  });
});

describe("解析公开搜索结果", () => {
  it("解析 DuckDuckGo HTML，并去掉跳转包装和重复首页", () => {
    const html = `
      <a class="result__a" href="https://duckduckgo.com/l/?uddg=https%3A%2F%2Fwww.petsbrand.com%2Fabout">Pets Brand</a>
      <a class="result__a" href="https://www.petsbrand.com/contact">Pets Brand Contact</a>
      <a class="result__a" href="https://www.linkedin.com/company/petsbrand">LinkedIn</a>
      <a class="result__a" href="https://other-brand.com/">Other Brand</a>
    `;
    const hits = parseDuckDuckGoHtml(html);
    expect(hits.map((h) => h.url)).toEqual(["https://www.petsbrand.com/", "https://other-brand.com/"]);
    expect(hits[0].title).toContain("Pets Brand");
  });

  it("解析 Brave 与 SerpAPI 的官网结果", () => {
    expect(
      parseBraveResults({
        web: {
          results: [
            { title: "A", url: "https://a-brand.com/pages/contact", description: "独立站" },
            { title: "LI", url: "https://linkedin.com/company/a", description: "" },
          ],
        },
      }).map((h) => h.url)
    ).toEqual(["https://a-brand.com/"]);

    expect(
      parseSerpApiResults({
        organic_results: [{ title: "B", link: "https://b-brand.com/about", snippet: "DTC" }],
      })[0]
    ).toMatchObject({ url: "https://b-brand.com/", snippet: "DTC" });
  });

  it("解析 360 桌面和移动结果，并丢掉排行榜、天猫和重复首页", () => {
    const desktop = `
      <h3 class="res-title"><a href="https://www.so.com/link?m=abc">耐威克官网</a></h3>
      <a data-mdurl="http://www.navarch.com.cn/">耐威克</a>
      <h3 class="res-title">品牌网排行榜</h3>
      <a data-mdurl="https://www.chinapp.com/paihang/chongwuyongpin">排行</a>
      <h3 class="res-title">爱丽思官网</h3>
      <a data-mdurl="http://www.iris.net.cn/about">爱丽思</a>
      <a data-mdurl="http://www.iris.net.cn/">爱丽思首页</a>
    `;
    expect(parseSo360Html(desktop).map((h) => h.url)).toEqual([
      "https://www.navarch.com.cn/",
      "https://www.iris.net.cn/",
    ]);

    const mobile = `
      <div class="g-card res-list" data-pcurl="https://www.nourse.cn/about">
        <h3 class="res-title">卫仕官网</h3>
      </div>
      <div class="g-card res-list" data-pcurl="https://yeecwyp.tmall.com/">
        <h3 class="res-title">天猫旗舰店</h3>
      </div>
      <div class="g-card res-list" data-pcurl="https://www.zhihu.com/question/1">
        <h3 class="res-title">知乎</h3>
      </div>
    `;
    expect(parseSo360Html(mobile).map((h) => h.url)).toEqual(["https://www.nourse.cn/"]);
  });

  it("丢掉加盟连锁，并把官网标题收成品牌名", () => {
    const html = `
      <div class="g-card res-list" data-pcurl="https://www.apetdog.com/">
        <h3 class="res-title">宠物店加盟_宠物连锁店_开宠物店</h3>
      </div>
      <div class="g-card res-list" data-pcurl="https://www.boqii.com/about">
        <h3 class="res-title">波奇宠物官网｜健康宠物生活，从波奇开始</h3>
      </div>
    `;
    const hits = parseSo360Html(html);
    expect(hits.map((h) => h.url)).toEqual(["https://www.boqii.com/"]);
    expect(hits[0].title).toBe("波奇宠物");
  });
});

describe("搜索配置", () => {
  it("未配置 key 时仍可走公开结果页，不把未配置当成已接搜索服务", () => {
    expect(publicSearchConfigured()).toBe(false);
  });
});
