// Budget Tracker JavaScript
// Handles adding/removing transactions, calculating totals, and persisting to localStorage

(function () {
    const STORAGE_KEY = 'budget_tracker_transactions_v1';
    const THEME_KEY = 'budget_theme';

    // Theme helpers
    function applyTheme(theme) {
        if (theme === 'dark') {
            document.documentElement.setAttribute('data-theme', 'dark');
            document.body.setAttribute('data-theme', 'dark');
            const btn = document.getElementById('theme-toggle');
            if (btn) btn.textContent = '☀️';
        } else {
            document.documentElement.removeAttribute('data-theme');
            document.body.removeAttribute('data-theme');
            const btn = document.getElementById('theme-toggle');
            if (btn) btn.textContent = '🌙';
        }
    }

    function initTheme() {
        const saved = localStorage.getItem(THEME_KEY);
        if (saved === 'dark' || saved === 'light') {
            applyTheme(saved);
        } else {
            const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
            applyTheme(prefersDark ? 'dark' : 'light');
        }

        const toggle = document.getElementById('theme-toggle');
        if (toggle) {
            toggle.addEventListener('click', function () {
                const currentIsDark = document.documentElement.getAttribute('data-theme') === 'dark';
                const newTheme = currentIsDark ? 'light' : 'dark';
                applyTheme(newTheme);
                localStorage.setItem(THEME_KEY, newTheme);
            });
        }
    }

    // Transactions state
    let transactions = [];
    let editingId = null;

    const INCOME_CATEGORIES = ['Salary', 'YTM Savings'];
    const EXPENSE_CATEGORIES = ['Food', 'Travel', 'EMI', 'Home', 'Investment', 'Shopping', 'Grooming', 'Electronics', 'Entertainment', 'Health', 'Education', 'Clothing'];

    // Helpers
    function generateId() {
        return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    }

    function formatCurrency(value) {
        return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(value);
    }

    function saveTransactions() {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(transactions));
    }

    function loadTransactions() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (!raw) return [];
            const parsed = JSON.parse(raw);
            if (!Array.isArray(parsed)) return [];
            return parsed;
        } catch (e) {
            console.error('Failed to load transactions from storage', e);
            return [];
        }
    }

    // UI Updaters (guard elements that may not exist on every page)
    function updateSummary() {
        const totalIncomeEl = document.getElementById('total-income');
        const totalExpensesEl = document.getElementById('total-expenses');
        const balanceEl = document.getElementById('balance');

        if (!totalIncomeEl || !totalExpensesEl || !balanceEl) return; // not on this page

        const income = transactions
            .filter(t => t.amount > 0)
            .reduce((s, t) => s + t.amount, 0);
        const expenses = transactions
            .filter(t => t.amount < 0)
            .reduce((s, t) => s + t.amount, 0);

        const balance = income + expenses;

        totalIncomeEl.textContent = formatCurrency(income);
        totalExpensesEl.textContent = formatCurrency(Math.abs(expenses));
        balanceEl.textContent = formatCurrency(balance);

        if (balance < 0) {
            balanceEl.style.color = 'red';
        } else if (balance === 0) {
            balanceEl.style.color = 'black';
        } else {
            balanceEl.style.color = 'green';
        }
    }

    function formatDateTime(iso) {
        try {
            const d = new Date(iso);
            return new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' }).format(d);
        } catch (e) {
            return iso;
        }
    }

    // CSV export helpers
    function escapeCSV(value) {
        if (value === null || value === undefined) return '""';
        // convert to string and double any quotes
        const s = String(value).replace(/"/g, '""');
        return '"' + s + '"';
    }

    function transactionsToCSV(items) {
        const header = ['Category','Date','Description','Amount','Type'];
        const lines = [header.map(escapeCSV).join(',')];
        for (const t of items) {
            const dateIso = (t.createdAt) ? (new Date(t.createdAt)).toISOString() : '';
            const row = [
                t.category || '',
                dateIso,
                t.description || '',
                t.amount != null ? String(t.amount) : '',
                t.amount < 0 ? 'Expense' : 'Income'
            ];
            lines.push(row.map(escapeCSV).join(','));
        }
        return lines.join('\n');
    }

    function downloadCSV() {
        if (!transactions || transactions.length === 0) {
            alert('No transactions to export.');
            return;
        }
        const csv = transactionsToCSV(transactions);
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        const stamp = new Date().toISOString().slice(0,19).replace(/[T:]/g,'-');
        a.download = 'transactions_' + stamp + '.csv';
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
    }

    function renderTransactions() {
        const historyTbody = document.getElementById('transaction-history');
        if (!historyTbody) return; // not on this page

        historyTbody.innerHTML = '';
        if (transactions.length === 0) {
            const tr = document.createElement('tr');
            const td = document.createElement('td');
            td.colSpan = 6; // updated for Date column
            td.style.textAlign = 'center';
            td.style.opacity = '0.7';
            td.textContent = 'No transactions yet — add your first one in the dashboard.';
            tr.appendChild(td);
            historyTbody.appendChild(tr);
            return;
        }

        transactions.forEach(t => {
            const tr = document.createElement('tr');

            // If the current row is being edited, render inputs
            if (t.id === editingId) {
                const categoryTd = document.createElement('td');
                const catSelect = document.createElement('select');
                catSelect.className = 'table-select';
                catSelect.setAttribute('data-field', 'category');

                const curType = t.amount < 0 ? 'expense' : 'income';
                const initialCats = curType === 'expense' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES;
                initialCats.forEach(cat => {
                    const opt = document.createElement('option');
                    opt.value = cat;
                    opt.textContent = cat;
                    if (t.category === cat) opt.selected = true;
                    catSelect.appendChild(opt);
                });
                categoryTd.appendChild(catSelect);

                const dateTd = document.createElement('td');
                dateTd.textContent = formatDateTime(t.createdAt);
                dateTd.style.whiteSpace = 'nowrap';
                dateTd.style.opacity = '0.9';

                const descTd = document.createElement('td');
                const descInput = document.createElement('input');
                descInput.type = 'text';
                descInput.value = t.description;
                descInput.className = 'table-input';
                descInput.setAttribute('data-field', 'description');
                descTd.appendChild(descInput);

                const amountTd = document.createElement('td');
                const amountInput = document.createElement('input');
                amountInput.type = 'number';
                amountInput.value = Math.abs(t.amount);
                amountInput.className = 'table-input';
                amountInput.setAttribute('data-field', 'amount');
                amountTd.appendChild(amountInput);

                const typeTd = document.createElement('td');
                const typeSelect = document.createElement('select');
                typeSelect.className = 'table-select';
                typeSelect.setAttribute('data-field', 'type');
                const optInc = document.createElement('option'); optInc.value = 'income'; optInc.textContent = 'Income';
                const optExp = document.createElement('option'); optExp.value = 'expense'; optExp.textContent = 'Expense';
                typeSelect.appendChild(optInc);
                typeSelect.appendChild(optExp);
                typeSelect.value = curType;

                // When type changes, update categories list
                typeSelect.addEventListener('change', function () {
                    const list = this.value === 'expense' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES;
                    catSelect.innerHTML = '';
                    list.forEach(cat => {
                        const opt = document.createElement('option');
                        opt.value = cat;
                        opt.textContent = cat;
                        catSelect.appendChild(opt);
                    });
                });

                typeTd.appendChild(typeSelect);

                const actionTd = document.createElement('td');
                const saveBtn = document.createElement('button');
                saveBtn.textContent = 'Save';
                saveBtn.className = 'save-btn';
                saveBtn.setAttribute('data-id', t.id);

                const cancelBtn = document.createElement('button');
                cancelBtn.textContent = 'Cancel';
                cancelBtn.className = 'cancel-btn';

                actionTd.appendChild(saveBtn);
                actionTd.appendChild(cancelBtn);

                // Set data-labels for responsive stacked layout
                categoryTd.dataset.label = 'Category';
                dateTd.dataset.label = 'Date';
                descTd.dataset.label = 'Description';
                amountTd.dataset.label = 'Amount';
                typeTd.dataset.label = 'Type';
                actionTd.dataset.label = 'Action';

                tr.appendChild(categoryTd);
                tr.appendChild(dateTd);
                tr.appendChild(descTd);
                tr.appendChild(amountTd);
                tr.appendChild(typeTd);
                tr.appendChild(actionTd);
            } else {
                const categoryTd = document.createElement('td');
                categoryTd.textContent = t.category || '—';

                const dateTd = document.createElement('td');
                dateTd.textContent = formatDateTime(t.createdAt);
                dateTd.style.whiteSpace = 'nowrap';
                dateTd.style.opacity = '0.9';

                const descTd = document.createElement('td');
                descTd.textContent = t.description;

                const amountTd = document.createElement('td');
                amountTd.textContent = formatCurrency(t.amount);
                amountTd.style.fontWeight = '600';
                amountTd.style.color = t.amount < 0 ? 'red' : 'green';

                const typeTd = document.createElement('td');
                typeTd.textContent = t.amount < 0 ? 'Expense' : 'Income';

                const actionTd = document.createElement('td');
                const editBtn = document.createElement('button');
                editBtn.textContent = 'Edit';
                editBtn.className = 'edit-btn';
                editBtn.setAttribute('data-id', t.id);

                const delBtn = document.createElement('button');
                delBtn.textContent = 'Delete';
                delBtn.className = 'delete-btn';
                delBtn.setAttribute('data-id', t.id);

                actionTd.appendChild(editBtn);
                actionTd.appendChild(delBtn);

                // Set data-labels for responsive stacked layout
                categoryTd.dataset.label = 'Category';
                dateTd.dataset.label = 'Date';
                descTd.dataset.label = 'Description';
                amountTd.dataset.label = 'Amount';
                typeTd.dataset.label = 'Type';
                actionTd.dataset.label = 'Action';

                tr.appendChild(categoryTd);
                tr.appendChild(dateTd);
                tr.appendChild(descTd);
                tr.appendChild(amountTd);
                tr.appendChild(typeTd);
                tr.appendChild(actionTd);
            }

            historyTbody.appendChild(tr);
        });
    }

    // Actions
    function addTransaction(description, amount, category) {
        const transaction = {
            id: generateId(),
            description: description.trim(),
            amount: Number(amount),
            category: category || '',
            createdAt: new Date().toISOString()
        };

        transactions.unshift(transaction);
        saveTransactions();
        render();
    }

    function removeTransaction(id) {
        const idx = transactions.findIndex(t => t.id === id);
        if (idx === -1) return;
        transactions.splice(idx, 1);
        if (editingId === id) editingId = null;
        saveTransactions();
        render();
    }

    function updateTransaction(id, { description, amount, category }) {
        const idx = transactions.findIndex(t => t.id === id);
        if (idx === -1) return;
        transactions[idx].description = description;
        transactions[idx].amount = Number(amount);
        transactions[idx].category = category;
        saveTransactions();
        render();
    }

    function render() {
        renderTransactions();
        updateSummary();
    }

    // Event handlers (only attach when elements exist on the page)
    const form = document.getElementById('transaction-form');
    if (form) {
        const descriptionInput = document.getElementById('description');
        const amountInput = document.getElementById('amount');
        const categorySelect = document.getElementById('category');
        const typeSelect = document.getElementById('type');



        function setCategoryOptions(type) {
            // clear existing options
            categorySelect.innerHTML = '';
            const placeholder = document.createElement('option');
            placeholder.value = '';
            placeholder.textContent = 'Select category';
            placeholder.disabled = true;
            placeholder.selected = true;
            categorySelect.appendChild(placeholder);

            const list = type === 'expense' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES;
            list.forEach(cat => {
                const opt = document.createElement('option');
                opt.value = cat;
                opt.textContent = cat;
                categorySelect.appendChild(opt);
            });

            // Update custom dropdown UI (if present)
            if (typeof refreshCustomDropdownForSelect === 'function') {
                refreshCustomDropdownForSelect(categorySelect);
            }
        }

        // --- Custom dropdown helpers ---
        // Close any open custom dropdowns
        function closeAllDropdowns() {
            document.querySelectorAll('.dropdown.open').forEach(dd => {
                dd.classList.remove('open');
                const sel = dd.querySelector('.selected');
                if (sel) sel.setAttribute('aria-expanded', 'false');
                dd.querySelectorAll('.options [role="option"]').forEach(o => o.classList.remove('focused'));
            });
        }

        function initCustomDropdownForSelect(selectEl) {
            if (!selectEl) return;
            const id = selectEl.id;
            const dd = document.querySelector(`.dropdown[data-linked-select="${id}"]`);
            if (!dd) return;
            const selected = dd.querySelector('.selected');
            const optionsContainer = dd.querySelector('.options');

            function build() {
                optionsContainer.innerHTML = '';
                Array.from(selectEl.options).forEach(opt => {
                    const div = document.createElement('div');
                    div.setAttribute('role', 'option');
                    div.dataset.value = opt.value;
                    div.textContent = opt.text;
                    if (opt.disabled) div.setAttribute('aria-disabled', 'true');
                    if (opt.selected) div.setAttribute('aria-selected', 'true');
                    optionsContainer.appendChild(div);
                });

                const cur = selectEl.options[selectEl.selectedIndex];
                const displayText = (cur && cur.value !== '') ? cur.text : (selectEl.id === 'category' ? 'Select category' : (cur ? cur.text : ''));
                selected.innerHTML = `${displayText} <span class="arrow">▾</span>`;
            }

            build();

            // Toggle open/close on click
            selected.addEventListener('click', function (e) {
                const isOpen = dd.classList.contains('open');
                closeAllDropdowns();
                if (!isOpen) {
                    dd.classList.add('open');
                    selected.setAttribute('aria-expanded', 'true');
                }
            });

            // Option click
            optionsContainer.addEventListener('click', function (e) {
                const opt = e.target.closest('[role="option"]');
                if (!opt || opt.getAttribute('aria-disabled') === 'true') return;
                selectEl.value = opt.dataset.value;
                Array.from(optionsContainer.querySelectorAll('[role="option"]')).forEach(o => o.removeAttribute('aria-selected'));
                opt.setAttribute('aria-selected', 'true');
                selected.innerHTML = `${opt.textContent} <span class="arrow">▾</span>`;
                dd.classList.remove('open');
                selected.setAttribute('aria-expanded', 'false');
                // Trigger native change so other code (e.g. category population) runs
                selectEl.dispatchEvent(new Event('change', { bubbles: true }));
            });

            // Keyboard navigation on the selected element
            selected.addEventListener('keydown', function (e) {
                const options = Array.from(optionsContainer.querySelectorAll('[role="option"]'));
                const focusedIndex = options.findIndex(o => o.classList.contains('focused'));
                if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    if (!dd.classList.contains('open')) {
                        closeAllDropdowns();
                        dd.classList.add('open');
                        selected.setAttribute('aria-expanded', 'true');
                        options[0]?.classList.add('focused');
                        options[0]?.scrollIntoView({ block: 'nearest' });
                    } else {
                        const n = Math.min(options.length - 1, (focusedIndex === -1 ? 0 : focusedIndex + 1));
                        options.forEach(o => o.classList.remove('focused'));
                        options[n]?.classList.add('focused');
                        options[n]?.scrollIntoView({ block: 'nearest' });
                    }
                } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    if (!dd.classList.contains('open')) {
                        closeAllDropdowns();
                        dd.classList.add('open');
                        selected.setAttribute('aria-expanded', 'true');
                        options[options.length - 1]?.classList.add('focused');
                        options[options.length - 1]?.scrollIntoView({ block: 'nearest' });
                    } else {
                        const n = Math.max(0, (focusedIndex === -1 ? options.length - 1 : focusedIndex - 1));
                        options.forEach(o => o.classList.remove('focused'));
                        options[n]?.classList.add('focused');
                        options[n]?.scrollIntoView({ block: 'nearest' });
                    }
                } else if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    if (!dd.classList.contains('open')) {
                        dd.classList.add('open');
                        selected.setAttribute('aria-expanded', 'true');
                        options[0]?.classList.add('focused');
                    } else {
                        const opt = options.find(o => o.classList.contains('focused')) || options[0];
                        if (opt) opt.click();
                    }
                } else if (e.key === 'Escape') {
                    dd.classList.remove('open');
                    selected.setAttribute('aria-expanded', 'false');
                    options.forEach(o => o.classList.remove('focused'));
                }
            });

            // Close when clicking outside
            document.addEventListener('click', function (e) {
                if (!dd.contains(e.target)) {
                    dd.classList.remove('open');
                    selected.setAttribute('aria-expanded', 'false');
                    optionsContainer.querySelectorAll('[role="option"]').forEach(o => o.classList.remove('focused'));
                }
            });

            // Expose refresh so we can rebuild options when native select changes
            dd._refresh = build;
        }

        function refreshCustomDropdownForSelect(selectEl) {
            const dd = document.querySelector(`.dropdown[data-linked-select="${selectEl.id}"]`);
            if (!dd) return;
            if (typeof dd._refresh === 'function') dd._refresh();
        }

        // initialize based on current type
        setCategoryOptions(typeSelect.value);

        // Initialize custom dropdowns so UI matches the native selects
        if (typeof initCustomDropdownForSelect === 'function') {
            initCustomDropdownForSelect(typeSelect);
            initCustomDropdownForSelect(categorySelect);
        }

        typeSelect.addEventListener('change', function () {
            const prev = categorySelect.value;
            setCategoryOptions(this.value);
            // restore previous selection if still valid
            if (prev) {
                const exists = Array.from(categorySelect.options).some(o => o.value === prev);
                if (exists) categorySelect.value = prev;
            }
        });

        form.addEventListener('submit', function (e) {
            e.preventDefault();
            const desc = descriptionInput.value.trim();
            const rawAmount = amountInput.value;
            const selectedCategory = categorySelect.value;
            const selectedType = typeSelect.value; // 'income' or 'expense'

            if (!desc) {
                alert('Please enter a description.');
                return;
            }

            if (!selectedCategory) {
                alert('Please select a category.');
                return;
            }

            if (rawAmount === '' || rawAmount === null) {
                alert('Please enter an amount.');
                return;
            }

            const parsed = parseFloat(rawAmount);
            if (Number.isNaN(parsed) || parsed === 0) {
                alert('Please enter a non-zero numeric amount.');
                return;
            }

            const amount = selectedType === 'expense' ? -Math.abs(parsed) : Math.abs(parsed);

            addTransaction(desc, amount, selectedCategory);

            // Clear inputs
            descriptionInput.value = '';
            amountInput.value = '';
            typeSelect.value = 'income';
            setCategoryOptions('income');
            descriptionInput.focus();
        });
    }

    const historyTbody = document.getElementById('transaction-history');
    if (historyTbody) {
        historyTbody.addEventListener('click', function (e) {
            // Edit
            const editBtn = e.target.closest('button.edit-btn');
            if (editBtn) {
                const id = editBtn.getAttribute('data-id');
                if (!id) return;
                if (editingId && editingId !== id) {
                    alert('Finish or cancel the current edit first.');
                    return;
                }
                editingId = id;
                render();
                return;
            }

            // Save
            const saveBtn = e.target.closest('button.save-btn');
            if (saveBtn) {
                const id = saveBtn.getAttribute('data-id');
                if (!id) return;
                const row = saveBtn.closest('tr');
                const descInput = row.querySelector('input[data-field="description"]');
                const amountInput = row.querySelector('input[data-field="amount"]');
                const catSelect = row.querySelector('select[data-field="category"]');
                const typeSelect = row.querySelector('select[data-field="type"]');

                const desc = descInput ? descInput.value.trim() : '';
                const cat = catSelect ? catSelect.value : '';
                const rawAmount = amountInput ? amountInput.value : '';
                const type = typeSelect ? typeSelect.value : 'income';

                if (!desc) { alert('Please enter a description.'); return; }
                if (!cat) { alert('Please select a category.'); return; }
                if (rawAmount === '' || rawAmount === null) { alert('Please enter an amount.'); return; }
                const parsed = parseFloat(rawAmount);
                if (Number.isNaN(parsed) || parsed === 0) { alert('Please enter a non-zero numeric amount.'); return; }

                const amount = type === 'expense' ? -Math.abs(parsed) : Math.abs(parsed);

                updateTransaction(id, { description: desc, amount: amount, category: cat });
                editingId = null;
                render();
                return;
            }

            // Cancel
            const cancelBtn = e.target.closest('button.cancel-btn');
            if (cancelBtn) {
                editingId = null;
                render();
                return;
            }

            // Delete
            const delBtn = e.target.closest('button.delete-btn');
            if (delBtn) {
                const id = delBtn.getAttribute('data-id');
                if (!id) return;
                const confirmDelete = confirm('Delete this transaction?');
                if (!confirmDelete) return;
                removeTransaction(id);
            }
        });
    }

    // Init
    function init() {
        transactions = loadTransactions();
        render();
        initTheme();

        const exportBtn = document.getElementById('export-csv');
        if (exportBtn) {
            exportBtn.addEventListener('click', function (e) {
                e.preventDefault();
                downloadCSV();
            });
        }

        const resetBtn = document.getElementById('reset-all');
        if (resetBtn) {
            resetBtn.addEventListener('click', function (e) {
                e.preventDefault();
                const confirmed = confirm('Delete ALL transactions? This action is irreversible. Do you want to continue?');
                if (!confirmed) return;
                // clear state and storage
                transactions = [];
                saveTransactions();
                render();
                alert('All transactions cleared. You can start fresh.');
            });
        }
    }

    // Expose for debugging (optional)
    window.BudgetTracker = {
        getTransactions: () => transactions,
        clearAll: () => { transactions = []; saveTransactions(); render(); }
    };

    document.addEventListener('DOMContentLoaded', init);
})();
