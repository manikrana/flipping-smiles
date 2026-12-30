#!/usr/bin/env ruby

require "csv"
require "json"
require "net/http"
require "uri"

EXCLUDED_PREFIXES = %w[marketing reference-images lora-training book-samples].freeze

supabase_url = ENV.fetch("SUPABASE_URL").sub(%r{/$}, "")
service_key = ENV.fetch("SUPABASE_SERVICE_ROLE_KEY")
csv_path = ARGV.fetch(0)

rows = CSV.read(csv_path, headers: true)
batches = rows.map do |row|
  paths = JSON.parse(row.fetch("paths"))
  expected_count = Integer(row.fetch("object_count"))
  raise "Batch #{row.fetch('batch_number')} count mismatch" unless paths.length == expected_count

  unsafe = paths.select { |path| EXCLUDED_PREFIXES.include?(path.split("/", 2).first) }
  raise "Excluded paths found: #{unsafe.join(', ')}" unless unsafe.empty?

  [row.fetch("batch_number"), paths]
end

all_paths = batches.flat_map(&:last)
raise "Duplicate paths found" unless all_paths.uniq.length == all_paths.length
raise "Expected 634 paths, got #{all_paths.length}" unless all_paths.length == 634

batches.each do |batch_number, paths|
  uri = URI("#{supabase_url}/storage/v1/object/assets")
  request = Net::HTTP::Delete.new(uri)
  request["Authorization"] = "Bearer #{service_key}"
  request["apikey"] = service_key
  request["Content-Type"] = "application/json"
  request.body = JSON.generate(prefixes: paths)

  response = Net::HTTP.start(uri.hostname, uri.port, use_ssl: true) do |http|
    http.request(request)
  end

  unless response.is_a?(Net::HTTPSuccess)
    abort "Batch #{batch_number} failed: HTTP #{response.code} #{response.body}"
  end

  puts "Batch #{batch_number}: deleted #{paths.length} objects"
end

puts "Cleanup complete: deleted #{all_paths.length} objects"
