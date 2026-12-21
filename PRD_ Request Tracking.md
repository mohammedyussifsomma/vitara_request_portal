# **PRD: Request Tracking tool (\$500 prize money)**

**Status:** Draft for review  
**Purpose:** Give requesters a reliable place to see what happened to their request and when they can expect an update or delivery.  
**Deadline** : Wednesday 23rd Dec, 2026  
**Example UI** : [https\://claude.ai/artifact/DF7DXoxHcVxME5h2aMCLiw](https://claude.ai/artifact/DF7DXoxHcVxME5h2aMCLiw)

## **1\. Problem**

Requests that are not selected for the current quarter can become difficult to track. Requesters may know their request was received, but not whether it remains in the backlog or when it might be addressed. They follow up with the product team to find out. The meeting called for a tracker that logs requests, shows status and an initial ETA, updates estimates as priorities change, and allows withdrawal. A sheet was considered an acceptable solution if it works.

## **2\. Goal**

A requester should be able to answer three questions without asking the product team:

1. **Was my request logged?**  
2. **What is happening with it?**  
3. **When should I expect it or the next decision about it?**

An estimate must be visibly different from a committed delivery date.

## **3\. Users**

| User | What they need |
| :---- | :---- |
| **Ops team** | Submit a request, check its progress, see changes, and withdraw it. |
| **Product team** | Review requests, maintain a complete backlog, set priorities, and communicate decisions. |
| **Stakeholder or team lead** | See requests affecting their team and understand what is planned versus still under review. |

## **4\. Core use cases**

### **UC1 : Check on a request outside the quarterly roadmap**

**Example:** An ops lead requests an inventory improvement. It is accepted for consideration but not selected for this quarter.

* The request remains visible in the tracker.  
* Its status makes clear that it is **not yet planned**.  
* The requester sees either a provisional timeframe or the date of the next review, not an invented delivery commitment.

### **UC2 : A priority changes**

**Example:** A newly urgent business request takes priority over the inventory improvement.

* The product team updates the affected request’s timeframe.  
* The tracker shows what changed, when, and a short reason.  
* The requester can see the latest estimate without asking for an update.

### **UC3 : A requester no longer needs the work**

**Example:** A team finds another way to solve its problem.

* The requester withdraws the request.  
* Its status changes to **Withdrawn**.  
* The record remains available so the team does not reconsider it as an open request.

### **UC4 : A request is declined**

**Example:** A request cannot proceed under the applicable data-handling rules.

* The product team marks it **Declined** and records the reason.  
* It does not silently disappear from the backlog.

## **5\. Product requirements**

### **5.1 Submit and find requests**

* A requester can create a request with a title, problem or need, and requesting team.  
* The system gives each request a unique ID and records its submission date.  
* Users can search or filter requests by ID, title, team, and status.  
* Requests remain findable even if they are not selected for the current quarter.

### **5.2 Show a clear status**

Every request has one current status. **Proposed labels for validation:**

| Status | Meaning |
| :---- | :---- |
| **Submitted** | Received; not yet reviewed. |
| **Under review** | Being assessed or clarified. |
| **Backlog** | Valid request; not currently scheduled. |
| **Planned** | Selected for an upcoming period. |
| **In progress** | Work has started. |
| **Done** | Work is complete. |
| **Declined** | Will not be pursued; reason provided. |
| **Withdrawn** | Requester no longer needs it. |

“Backlog” must not imply a delivery commitment.

### **5.3 Show timing honestly**

* A request may display a **provisional delivery window** once the product team has enough information to estimate it.  
* If it is too early to estimate delivery, display **“Not estimated”** and a **next review date** instead.  
* A committed delivery date, if one exists, is labelled separately from a provisional estimate.  
* Do not generate a precise date solely to fill an empty field.

**Example display:**

**Status:** Backlog  
**Delivery estimate:** Not estimated  
**Next review:** January planning cycle  
**Last update:** Request retained for prioritization; no delivery window agreed.

### **5.4 Record and communicate changes**

* Authorized product-team members can change a status, estimate, or next review date.  
* Each change records the date, editor, and a short explanation.  
* The request page shows the latest update and a history of earlier changes.  
* The requester is notified of material changes, or the team adopts a defined update cadence. The notification method is **to be decided**.

### **5.5 Withdraw a request**

* A requester can withdraw their own open request.  
* Withdrawal requires confirmation and may include an optional reason.  
* The request is no longer treated as active, but its history is retained.

## 

## **6\. Example request record**

| Field | Example |
| :---- | :---- |
| ID | REQ-104 |
| Title | Improve inventory reconciliation |
| Requesting team | Operations |
| Problem | Staff reconcile inventory manually across two sources. |
| Status | Backlog |
| Priority | Not yet assigned |
| Delivery estimate | Not estimated |
| Next review | January planning cycle |
| Last update | Not selected for the current quarter; remains in the backlog. |

The example illustrates the intended experience; it is not an actual request or agreed timeline.

## **7\. First-release boundaries**

**Include:** request log, searchable list, status, provisional timing or next review date, update history, and withdrawal.

**Do not require for the first release:** automated prioritization, automatic ETA calculation, or a custom-built application. Start with the simplest implementation that meets the requirements and can be maintained reliably.

The separate compliance-request screening process should be defined alongside this work, but this PRD does not assume its rules or approvals have been settled.

## **8\. Success measures**

* Requesters can find their requests and understand their current status.  
* Open requests have either a current timing estimate **or** a next review date.  
* Material changes have a visible explanation.  
* Fewer follow-ups ask only, “Where is my request?” or “When will it be done?”

Set baselines and targets before launch.

## **9\. Decisions needed before build**

1. Who owns review, prioritization, and ongoing updates?  
2. Which requests are visible to everyone, and which need restricted access?  
3. When is the team allowed to publish a delivery estimate?  
4. What update cadence can the product team sustain?  
5. How should the compliance screen connect to request submission?  
6. Which status labels match the existing roadmap workflow?

**Release criterion:** A requester can submit a request, find it later, understand its status and timing, see why that timing changed, and withdraw(Possibly) it without needing to ask someone for a manual update.

