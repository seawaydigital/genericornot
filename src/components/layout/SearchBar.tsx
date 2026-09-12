"use client";

import { useRef, useState, FormEvent } from "react";
import { useRouter } from "next/navigation";

interface PopularChip {
  label: string;
  query: string;
}

interface SearchBarProps {
  popular?: PopularChip[];
  className?: string;
}

export function SearchBar({ popular, className = "" }: SearchBarProps) {
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const trimmed = query.trim();
    if (trimmed) {
      router.push(`/search?q=${encodeURIComponent(trimmed)}`);
    }
  }

  function handleChipClick(chipQuery: string) {
    router.push(`/search?q=${encodeURIComponent(chipQuery)}`);
  }

  function handleClear() {
    setQuery("");
    inputRef.current?.focus();
  }

  return (
    <div className={className}>
      <form onSubmit={handleSubmit} role="search">
        <div className="relative">
          <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-4">
            <svg
              className="h-5 w-5 text-gray-500"
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 20 20"
              fill="currentColor"
              aria-hidden="true"
            >
              <path
                fillRule="evenodd"
                d="M9 3.5a5.5 5.5 0 100 11 5.5 5.5 0 000-11zM2 9a7 7 0 1112.452 4.391l3.328 3.329a.75.75 0 11-1.06 1.06l-3.329-3.328A7 7 0 012 9z"
                clipRule="evenodd"
              />
            </svg>
          </div>
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search comparisons"
            placeholder="Find your favorite generic (e.g. Ibuprofen, Greek Yogurt)..."
            className={`block w-full rounded-2xl border border-gray-200 bg-white py-3.5 pl-12 text-gray-900 placeholder-gray-500 focus:border-[#0d1b4a]/30 focus:outline-none focus:ring-2 focus:ring-[#0d1b4a]/10 transition-all duration-200 ${
              query ? "pr-11" : "pr-4"
            }`}
          />
          {query && (
            <button
              type="button"
              onClick={handleClear}
              aria-label="Clear search"
              className="absolute inset-y-0 right-0 flex items-center pr-4 text-gray-500 transition-colors hover:text-gray-900"
            >
              <svg className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                <path d="M6.28 5.22a.75.75 0 00-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 101.06 1.06L10 11.06l3.72 3.72a.75.75 0 101.06-1.06L11.06 10l3.72-3.72a.75.75 0 00-1.06-1.06L10 8.94 6.28 5.22z" />
              </svg>
            </button>
          )}
        </div>
      </form>

      {popular && popular.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          <span id="popular-searches-label" className="text-sm text-gray-500">
            Popular:
          </span>
          <ul
            aria-labelledby="popular-searches-label"
            className="flex flex-wrap justify-center gap-2"
          >
            {popular.map((chip) => (
              <li key={chip.query}>
                <button
                  type="button"
                  onClick={() => handleChipClick(chip.query)}
                  className="rounded-full bg-gray-100 px-3.5 py-1 text-sm text-gray-600 transition-colors hover:bg-gray-200 hover:text-gray-900"
                >
                  {chip.label}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
