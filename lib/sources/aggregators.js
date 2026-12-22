// Free remote-job feeds. Each asks for credit and a link back, which the UI provides.
import { getJson, job, money } from "./util.js";

export async function remotive(fetchImpl) {
  const d = await getJson("https://remotive.com/api/remote-jobs?category=software-dev", fetchImpl);
  return d.jobs.map((j) => job({ id: j.id, source: "remotive", company: j.company_name, title: j.title, location: j.candidate_required_location, url: j.url, postedAt: Date.parse(j.publication_date + "Z"), summary: j.description?.slice(0, 1500), tags: j.tags, salary: j.salary, remote: true }));
}

export async function remoteok(fetchImpl) {
  const d = await getJson("https://remoteok.com/api", fetchImpl);
  // the first element is the licence notice
  return d.filter((j) => j.id).map((j) => job({ id: j.id, source: "remoteok", company: j.company, title: j.position, location: j.location, url: j.url, postedAt: j.epoch * 1000, summary: j.description?.slice(0, 1500), tags: j.tags, salary: money(j.salary_min, j.salary_max), remote: true }));
}

export async function jobicy(fetchImpl) {
  const d = await getJson("https://jobicy.com/api/v2/remote-jobs?count=100&industry=engineering", fetchImpl);
  return d.jobs.map((j) => job({ id: j.id, source: "jobicy", company: j.companyName, title: j.jobTitle, location: j.jobGeo, url: j.url, postedAt: Date.parse(j.pubDate), summary: j.jobExcerpt, tags: [].concat(j.jobIndustry || []), remote: true }));
}
