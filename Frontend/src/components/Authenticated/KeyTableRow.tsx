import * as React from "react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/Badge"
import { TableRow, TableCell } from "@/components/ui/Table"
import { Eye, Trash2 } from "lucide-react"
import type { ApiKey } from "@/types"
import { formatDate } from "@/lib/metrics"

interface KeyTableRowProps {
  apiKey: ApiKey
  onView: (id: string) => void
  onDelete: (apiKey: ApiKey) => void
}

const statusVariant = (
  status: ApiKey["keyStatus"]
): "active" | "revoked" | "suspended" | "pending" => {
  switch (status) {
    case "active":
      return "active"
    case "revoked":
    case "blacklisted":
      return "revoked"
    case "expired":
      return "pending"
    default:
      return "pending"
  }
}

/**
 * The key itself is never available after creation — the backend stores only a
 * bcrypt hash. We show the stored prefix and last four characters, which is
 * enough to tell two keys apart without exposing anything usable.
 */
const KeyTableRow = React.memo(function KeyTableRow({
  apiKey,
  onView,
  onDelete,
}: KeyTableRowProps) {
  const masked = `${apiKey.keyPrefix ?? ""}••••${apiKey.keyHint ?? ""}`

  return (
    <TableRow>
      <TableCell className="font-medium text-on-surface">{apiKey.name}</TableCell>
      <TableCell>
        <code className="text-code text-secondary">{masked}</code>
      </TableCell>
      <TableCell>
        <Badge variant={statusVariant(apiKey.keyStatus)}>{apiKey.keyStatus}</Badge>
      </TableCell>
      <TableCell className="hidden text-secondary sm:table-cell">
        {apiKey.environment}
      </TableCell>
      <TableCell className="hidden text-secondary md:table-cell">
        {formatDate(apiKey.createdAt)}
      </TableCell>
      <TableCell className="hidden text-secondary lg:table-cell">
        {formatDate(apiKey.lastUsedAt)}
      </TableCell>
      <TableCell>
        <div className="flex justify-end gap-1">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => onView(apiKey._id)}
            aria-label={`View ${apiKey.name}`}
          >
            <Eye className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => onDelete(apiKey)}
            aria-label={`Delete ${apiKey.name}`}
            className="text-destructive"
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </TableCell>
    </TableRow>
  )
})

export { KeyTableRow }
