import { useState } from "react"
import { EyeIcon, EyeOffIcon, MailIcon, LockIcon, UserIcon } from "lucide-react"
import { Input } from "@/components/base/Input"

interface AuthFormFieldProps {
  id: string
  name?: string
  label: string
  type: "email" | "password" | "text"
  value: string
  placeholder?: string
  helperText?: string
  autoComplete?: string
  onChange: (value: string) => void
  onBlur?: () => void
  error?: string | null
}

export function AuthFormField({
  id,
  name,
  label,
  type,
  value,
  placeholder,
  helperText,
  autoComplete,
  onChange,
  onBlur,
  error,
}: AuthFormFieldProps) {
  const [showPassword, setShowPassword] = useState(false)
  const isPasswordType = type === "password"
  const resolvedType = isPasswordType
    ? showPassword
      ? "text"
      : "password"
    : type

  const startIcon =
    type === "email" ? (
      <MailIcon className="size-4.5" />
    ) : type === "password" ? (
      <LockIcon className="size-4.5" />
    ) : (
      <UserIcon className="size-4.5" />
    )

  const endIcon = isPasswordType ? (
    <button
      type="button"
      tabIndex={-1}
      onClick={() => setShowPassword(!showPassword)}
      className="flex cursor-pointer items-center justify-center rounded-lg p-1 text-sekkha-slate transition-colors hover:text-sekkha-ink focus:outline-none"
      title={showPassword ? "Hide password" : "Show password"}
    >
      {showPassword ? (
        <EyeOffIcon className="size-4" />
      ) : (
        <EyeIcon className="size-4" />
      )}
    </button>
  ) : undefined

  return (
    <Input
      id={id}
      name={name || id}
      label={label}
      type={resolvedType}
      value={value}
      placeholder={
        placeholder ||
        (type === "email"
          ? "name@email.com"
          : type === "password"
            ? "••••••••"
            : "")
      }
      autoComplete={autoComplete || (
        type === "email"
          ? "email"
          : type === "password"
            ? id === "confirmPassword"
              ? "new-password"
              : "current-password"
            : "off"
      )}
      startIcon={startIcon}
      endIcon={endIcon}
      error={error}
      helperText={helperText}
      onBlur={onBlur}
      onChange={(e) => onChange(e.target.value)}
    />
  )
}
