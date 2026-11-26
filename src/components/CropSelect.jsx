export default function CropSelect({
  id = 'crop-select',
  crops,
  value,
  onChange,
  label = 'Crop',
}) {
  return (
    <div className="w-full sm:w-[260px] sm:min-w-[220px]">
      <label
        htmlFor={id}
        className="mb-[6px] block text-[14px] font-normal text-[#505050]"
      >
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-[48px] w-full rounded-[4px] border border-[#0E0E0E33] bg-[#FFFFFF] px-[14px] text-[16px] font-normal text-[#0E0E0E] focus:border-[#1A6FD4] focus:outline-none"
      >
        {crops.map((crop) => (
          <option key={crop.id} value={crop.id}>
            {crop.name}
          </option>
        ))}
      </select>
    </div>
  )
}
