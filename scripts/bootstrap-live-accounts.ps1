<#
Creates or updates the two Junior Golf Passport launch accounts without storing
account email addresses or passwords in the repository.

Run from the repo root and either pass the non-secret account details:
  .\scripts\bootstrap-live-accounts.ps1 `
    -OwnerEmail owner@example.com `
    -OwnerDisplayName "Passport Owner" `
    -AdminEmail admin@example.com `
    -AdminDisplayName "Passport Administrator"

Or run without parameters and answer the prompts. Passwords and the Supabase
service-role key are always collected through hidden secure prompts.
#>

[CmdletBinding()]
param(
  [string]$OwnerEmail,
  [string]$OwnerDisplayName,
  [string]$AdminEmail,
  [string]$AdminDisplayName,
  [string]$GolferSlug = "kara",
  [string]$SupabaseUrl = "https://znstslovujtpmydnrcxf.supabase.co"
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

function Read-RequiredText {
  param([Parameter(Mandatory = $true)][string]$Prompt)

  do {
    $value = (Read-Host $Prompt).Trim()
  } while (-not $value)
  return $value
}

function Read-SecretText {
  param([Parameter(Mandatory = $true)][string]$Prompt)

  $secure = Read-Host $Prompt -AsSecureString
  $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  try {
    return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
  } finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
  }
}

function Read-ConfirmedTemporaryPassword {
  param([Parameter(Mandatory = $true)][string]$AccountLabel)

  while ($true) {
    $password = Read-SecretText "Enter a unique temporary password for $AccountLabel (12+ characters)"
    if ($password.Length -lt 12) {
      Write-Warning "The temporary password must be at least 12 characters."
      continue
    }

    $confirmation = Read-SecretText "Re-enter the temporary password for $AccountLabel"
    if ($password -cne $confirmation) {
      Write-Warning "The passwords did not match. Try again."
      continue
    }
    return $password
  }
}

function Invoke-Bootstrap {
  param(
    [Parameter(Mandatory = $true)][string]$Email,
    [Parameter(Mandatory = $true)][string]$Password,
    [Parameter(Mandatory = $true)][string]$DisplayName,
    [Parameter(Mandatory = $true)][string]$ProfileRole,
    [Parameter(Mandatory = $true)][string]$MemberRole
  )

  $env:JGP_BOOTSTRAP_PASSWORD = $Password
  try {
    & deno run --allow-env --allow-net scripts/bootstrap-account.ts `
      --email $Email `
      --display-name $DisplayName `
      --profile-role $ProfileRole `
      --member-role $MemberRole `
      --golfer-slug $GolferSlug `
      --has-ai-access true `
      --must-change-password true

    if ($LASTEXITCODE -ne 0) {
      throw "Account bootstrap failed for the $ProfileRole account."
    }
  } finally {
    Remove-Item Env:\JGP_BOOTSTRAP_PASSWORD -ErrorAction SilentlyContinue
  }
}

if (-not $OwnerEmail) {
  $OwnerEmail = Read-RequiredText "Owner account email"
}
if (-not $OwnerDisplayName) {
  $OwnerDisplayName = Read-RequiredText "Owner display name"
}
if (-not $AdminEmail) {
  $AdminEmail = Read-RequiredText "Administrator account email"
}
if (-not $AdminDisplayName) {
  $AdminDisplayName = Read-RequiredText "Administrator display name"
}
if ($OwnerEmail.Trim().ToLowerInvariant() -eq $AdminEmail.Trim().ToLowerInvariant()) {
  throw "Owner and administrator accounts must use different email addresses."
}

$ownerTemporaryPassword = Read-ConfirmedTemporaryPassword "the owner account"
$adminTemporaryPassword = Read-ConfirmedTemporaryPassword "the administrator account"
$serviceRoleKey = Read-SecretText "Paste the Junior Golf Passport Supabase service-role key"
if (-not $serviceRoleKey) {
  throw "Service-role key is required to create or update auth users."
}

$env:JGP_SUPABASE_URL = $SupabaseUrl
$env:JGP_SUPABASE_SERVICE_ROLE_KEY = $serviceRoleKey

try {
  Invoke-Bootstrap `
    -Email $OwnerEmail.Trim() `
    -Password $ownerTemporaryPassword `
    -DisplayName $OwnerDisplayName.Trim() `
    -ProfileRole "owner" `
    -MemberRole "owner"

  Invoke-Bootstrap `
    -Email $AdminEmail.Trim() `
    -Password $adminTemporaryPassword `
    -DisplayName $AdminDisplayName.Trim() `
    -ProfileRole "admin" `
    -MemberRole "owner"
} finally {
  Remove-Item Env:\JGP_SUPABASE_SERVICE_ROLE_KEY -ErrorAction SilentlyContinue
  Remove-Item Env:\JGP_BOOTSTRAP_PASSWORD -ErrorAction SilentlyContinue
  $serviceRoleKey = $null
  $ownerTemporaryPassword = $null
  $adminTemporaryPassword = $null
}

Write-Host "Launch accounts are ready. Both accounts must change their temporary password on first sign-in."
