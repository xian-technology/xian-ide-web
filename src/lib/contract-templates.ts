/**
 * Contract templates for quick-start development.
 */

export const BLANK_CONTRACT = `# Contract: my_contract
# A blank Xian smart contract

@construct
def seed():
    """Called once when the contract is submitted."""
    pass

@export
def hello(name: str):
    """A simple exported function."""
    return f"Hello, {name}!"
`;

export const TOKEN_CONTRACT = `# XSC-001 Token Contract
# Implements the Xian token standard

balances = Hash(default_value=0)
approvals = Hash(default_value=0)
metadata = Hash()
operator = Variable()

@construct
def seed():
    operator.set(ctx.caller)
    metadata['token_name'] = 'My Token'
    metadata['token_symbol'] = 'MTK'
    metadata['token_logo_url'] = ''
    metadata['token_website'] = ''

    # Mint initial supply to the deployer
    balances[ctx.caller] = 1_000_000

@export
def change_metadata(key: str, value: Any):
    assert ctx.caller == operator.get(), 'Only the contract owner can change metadata'
    metadata[key] = value

@export
def transfer(amount: decimal, to: str):
    assert to != '', 'Recipient is required'
    assert amount > 0, 'Cannot send non-positive amount'
    assert balances[ctx.caller] >= amount, 'Insufficient balance'

    balances[ctx.caller] -= amount
    balances[to] += amount

@export
def approve(amount: decimal, to: str):
    assert to != '', 'Spender is required'
    assert amount >= 0, 'Cannot approve negative amount'
    approvals[ctx.caller, to] = amount

@export
def transfer_from(amount: decimal, to: str, main_account: str):
    assert to != '', 'Recipient is required'
    assert amount > 0, 'Cannot send non-positive amount'
    assert approvals[main_account, ctx.caller] >= amount, 'Not enough approval'
    assert balances[main_account] >= amount, 'Insufficient balance'

    approvals[main_account, ctx.caller] -= amount
    balances[main_account] -= amount
    balances[to] += amount

@export
def balance_of(address: str):
    return balances[address]
`;

export const STORAGE_CONTRACT = `# Storage Contract Example
# Demonstrates Hash and Variable storage

owner = Variable()
data = Hash()
counter = Variable()

@construct
def seed():
    owner.set(ctx.caller)
    counter.set(0)

@export
def set_data(key: str, value: str):
    data[key] = value
    counter.set(counter.get() + 1)

@export
def get_data(key: str):
    return data[key]

@export
def get_count():
    return counter.get()
`;

export const TEMPLATES = [
  {
    id: "blank",
    name: "Blank contract",
    summary: "A constructor and one exported function.",
    code: BLANK_CONTRACT,
  },
  {
    id: "token",
    name: "Token",
    summary: "Balances, transfers and approvals, following XSC-001.",
    code: TOKEN_CONTRACT,
  },
  {
    id: "storage",
    name: "Storage",
    summary: "Keep single values and keyed records on the chain.",
    code: STORAGE_CONTRACT,
  },
] as const;
