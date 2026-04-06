export default function YearFilter({ years, value, onChange }) {
  return (
    <div className="inline-flex flex-wrap gap-2 rounded-[22px] border border-black/8 bg-[#f8f1e7] p-2">
      {years.map((year) => {
        const isActive = year === value;

        return (
          <button
            key={year}
            type="button"
            onClick={() => onChange(year)}
            className={`rounded-full px-4 py-2 text-sm font-medium transition ${
              isActive
                ? "bg-[#16120d] text-[#f8f1e7] shadow-[0_10px_24px_rgba(22,18,13,0.22)]"
                : "bg-transparent text-[#5d544a] hover:bg-white/65 hover:text-[#16120d]"
            }`}
          >
            {year}
          </button>
        );
      })}
    </div>
  );
}
