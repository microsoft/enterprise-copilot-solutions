require "cgi"
require "json"
require "nokogiri"
require "pathname"
require "uri"
require "yaml"

def check(condition, message)
  raise message unless condition
end

root = Pathname.new(__dir__).parent
output = root.join("_site")
config = YAML.safe_load_file(root.join("_config.yml"))
base = "#{config.fetch("baseurl").delete_suffix("/")}/"
origin = URI(config.fetch("url"))
pages = output.glob("**/*.html").to_h do |file|
  [file, Nokogiri::HTML(file.read)]
end
check(pages.size >= 11, "Missing catalog, tags, guides, 404, or legacy redirects")

check_local_link = lambda do |attribute, from|
  page_url = "#{origin}#{base}#{from.relative_path_from(output)}"
  link = URI.join(page_url, attribute)
  next unless link.is_a?(URI::HTTP) && link.host == origin.host

  check(link.path.start_with?(base), "Link escapes the Pages base in #{from}: #{attribute}")
  target = output.join(CGI.unescapeURIComponent(link.path.delete_prefix(base)))
  target = target.join("index.html") if target.directory?
  check(target.file?, "Broken local link in #{from}: #{attribute}")
  if link.fragment && pages.key?(target)
    fragment = CGI.unescapeURIComponent(link.fragment)
    check(pages.fetch(target).css("[id]").any? { |node| node["id"] == fragment },
          "Broken fragment in #{from}: #{attribute}")
  end
end

pages.each do |file, document|
  ids = document.css("[id]").map { |node| node["id"] }
  check(ids.uniq.size == ids.size, "Duplicate element IDs in #{file}")
  check(document.css("h1").size == 1, "Expected one page heading in #{file}")
  check(!document.to_html.match?(/turbo-adventure-1qkg5n5|copilot-enterprise-agents-procode/),
        "Stale host or repository in #{file}")
  unless file.to_s.include?("/for-your-")
    title = document.at_css(".site-title")
    check(title&.text&.strip == config.fetch("title"), "Missing readable site title in #{file}")
    check(title.at_css('img[alt=""]'), "Header icon must not duplicate the title for screen readers in #{file}")
  end
  document.css("[href], [src]").each do |node|
    %w[href src].each do |attribute|
      check_local_link.call(node[attribute], file) if node[attribute]
    end
  end
end

catalog = pages.fetch(output.join("index.html"))
tags = pages.fetch(output.join("tags/index.html"))
search = JSON.parse(output.join("assets/js/search-data.json").read).values
search.each { |entry| check_local_link.call(entry.fetch("url"), output.join("index.html")) }
check(search.none? { |entry| entry.fetch("url").match?(/for-your-|404\.html/) },
      "Redirects or 404 page leaked into search")

root.glob("samples/*.md").each do |source|
  frontmatter, body = source.read.split(/^---\s*$\n?/, 3).drop(1)
  metadata = YAML.safe_load(frontmatter)
  slug = source.basename(".md").to_s
  url = "#{base}samples/#{slug}/"
  guide = pages.fetch(output.join("samples", slug, "index.html"))
  check(guide.at_css(".site-nav"), "Missing theme navigation in #{slug}")
  check(guide.at_css("#search-input"), "Missing theme search in #{slug}")
  check(guide.at_css('link[rel="canonical"]')&.[]("href") == "#{origin}#{url}",
        "Wrong canonical guide URL in #{slug}")
  check(catalog.css("h2 a").any? { |node| node["href"] == url }, "Missing catalog entry: #{slug}")
  check(guide.css(".site-nav a").any? { |node| node["href"] == url }, "Missing sidebar guide: #{slug}")
  check(search.any? { |entry| entry.fetch("url") == url }, "Guide missing from search: #{slug}")
  diagrams = guide.css("code.language-mermaid")
  check(diagrams.size == body.scan(/^```mermaid$/).size,
        "Missing Mermaid source in #{slug}")
  check(guide.css('script[type="module"]').any? { |node| node.text.include?("import mermaid") },
        "Missing theme Mermaid initialization in #{slug}")
  metadata.fetch("tags").each do |tag|
    check(tags.css("h2").any? { |heading| heading.text.strip == tag }, "Missing tag: #{tag}")
  end
end

%w[
  for-your-employees/index.html
  for-your-customers/index.html
  for-your-employees/adk-mcs-delegated-auth.html
  for-your-employees/m365-langgraph-mcs-tool.html
].each do |route|
  check(pages.key?(output.join(route)), "Missing published redirect: #{route}")
end

pages.each do |file, document|
  next unless file.to_s.include?("/for-your-")

  source = root.join(file.relative_path_from(output))
  metadata = YAML.safe_load(source.read.split(/^---\s*$\n?/, 3)[1])
  destination = "#{origin}#{base}#{metadata.fetch("redirect_to").delete_prefix("/")}"
  check(document.at_css('link[rel="canonical"]')&.[]("href") == destination,
        "Wrong legacy destination in #{file}")
  check(document.css("script").any? { |node| node.text.include?("location.search + location.hash") },
        "Redirect loses query/fragment in #{file}")
  check(document.at_css("noscript meta[http-equiv='refresh']"), "Missing no-JavaScript redirect in #{file}")
  check(document.at_css("main a"), "Missing redirect fallback link in #{file}")
end

check(!output.join("Gemfile").exist? && !output.join("scripts").exist?,
      "Development files leaked into the published site")
check(output.join("assets/images/fluentui-icons-LICENSE.txt").file?,
      "Missing distributed Fluent icon license")
puts "Checked #{pages.size} pages: local links, fragments, headings, navigation, search, Mermaid, and legacy redirects."
